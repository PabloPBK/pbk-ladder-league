BEGIN;

CREATE TABLE public.communication_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_name text,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 1 AND 180 AND subject !~ '[[:cntrl:]]'),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 20000),
  url text CHECK (char_length(url) <= 2048 AND url ~* '^https?://'),
  priority text NOT NULL CHECK (priority IN ('normal', 'important', 'urgent')),
  requires_acknowledgment boolean NOT NULL DEFAULT false,
  notify_by_email boolean NOT NULL DEFAULT false,
  audience_all boolean NOT NULL DEFAULT false,
  audience_facilities text[] NOT NULL DEFAULT '{}' CHECK (audience_facilities <@ ARRAY['lynnwood','poulsbo']::text[]),
  audience_positions text[] NOT NULL DEFAULT '{}',
  audience_employees uuid[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent')),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  archived_at timestamptz,
  CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE TABLE public.communication_message_recipients (
  message_id uuid NOT NULL REFERENCES public.communication_messages(id) ON DELETE RESTRICT,
  employee_id uuid NOT NULL REFERENCES public.communication_employees(id) ON DELETE RESTRICT,
  staff_user_id uuid,
  employee_name text NOT NULL,
  read_at timestamptz,
  last_opened_at timestamptz,
  acknowledged_at timestamptz,
  reminded_at timestamptz,
  archived_at timestamptz,
  PRIMARY KEY (message_id,employee_id)
);

CREATE TABLE public.communication_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL,
  employee_id uuid NOT NULL,
  recipient_email text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('message','reminder')),
  send_day date NOT NULL,
  submission_status text NOT NULL DEFAULT 'pending' CHECK (submission_status IN ('pending','processing','submitted','failed','unconfirmed','skipped')),
  delivery_status text CHECK (delivery_status IN ('delivered','delivery_delayed','bounced','complained','suppressed','failed')),
  provider_id uuid UNIQUE,
  submitted_at timestamptz,
  delivered_at timestamptz,
  checked_at timestamptz,
  last_error text,
  attempts integer NOT NULL DEFAULT 0,
  first_attempt_at timestamptz,
  retry_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  leased_until timestamptz,
  FOREIGN KEY (message_id,employee_id) REFERENCES public.communication_message_recipients(message_id,employee_id),
  UNIQUE (message_id,employee_id,kind,send_day)
);

CREATE INDEX staff_inbox_employee ON public.communication_message_recipients(employee_id,archived_at,message_id);
CREATE INDEX staff_messages_by_status ON public.communication_messages(status,updated_at DESC,id);
CREATE INDEX staff_email_work ON public.communication_email_deliveries(retry_at,id)
  WHERE submission_status IN ('pending','processing');
CREATE INDEX staff_email_check ON public.communication_email_deliveries(checked_at,submitted_at,id)
  WHERE submission_status = 'submitted' AND (delivery_status IS NULL OR delivery_status = 'delivery_delayed');

ALTER TABLE public.communication_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_message_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communication_email_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.communication_messages, public.communication_message_recipients, public.communication_email_deliveries
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communication_messages TO service_role;
GRANT SELECT ON public.communication_message_recipients TO service_role;
GRANT SELECT, UPDATE ON public.communication_email_deliveries TO service_role;

CREATE VIEW staff_communications_private.eligible_employees AS
SELECT e.id, e.staff_user_id, e.display_name, e.preferred_email, e.facilities, e.position, e.email_notifications
FROM public.communication_employees e
LEFT JOIN staff_communications_private.staff_accounts a ON a.user_id = e.staff_user_id
WHERE e.active AND NOT staff_communications_private.workstation_name(e.display_name)
  AND (e.staff_user_id IS NULL OR a.status = 'confirmed');

CREATE FUNCTION staff_communications_private.is_message_staff(actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM staff_communications_private.staff_accounts a
    WHERE a.user_id = actor AND a.status = 'confirmed');
$$;

CREATE FUNCTION staff_communications_private.require_message_owner(actor uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path = ''
AS $$
BEGIN
  IF NOT staff_communications_private.is_message_staff(actor)
    OR NOT EXISTS (SELECT 1 FROM public.staff_lifecycle_owner o JOIN auth.users u ON u.id=o.owner_id
      WHERE o.owner_id=actor AND u.raw_app_meta_data->>'operations_role' IS DISTINCT FROM 'front_desk') THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff communications owner required';
  END IF;
END;
$$;

CREATE FUNCTION staff_communications_private.audience(draft public.communication_messages)
RETURNS SETOF staff_communications_private.eligible_employees LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT * FROM staff_communications_private.eligible_employees e
  WHERE draft.audience_all OR e.facilities && draft.audience_facilities
    OR e.position = ANY(draft.audience_positions) OR e.id = ANY(draft.audience_employees);
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA staff_communications_private FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.staff_communication_audience(actor uuid, target uuid DEFAULT NULL)
RETURNS TABLE(id uuid, name text, "position" text, facilities text[], has_login boolean, email_opted_in boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM staff_communications_private.require_message_owner(actor);
  IF target IS NULL THEN
    RETURN QUERY SELECT e.id,e.display_name,e.position,e.facilities,e.staff_user_id IS NOT NULL,e.email_notifications
      FROM staff_communications_private.eligible_employees e ORDER BY e.display_name,e.id;
  ELSE
    RETURN QUERY SELECT e.id,e.display_name,e.position,e.facilities,e.staff_user_id IS NOT NULL,e.email_notifications
      FROM public.communication_messages m CROSS JOIN LATERAL staff_communications_private.audience(m) e
      WHERE m.id=target AND m.status='draft' ORDER BY e.display_name,e.id;
  END IF;
END;
$$;

CREATE FUNCTION public.send_staff_communication(actor uuid, target uuid, expected_revision uuid, preview_ids uuid[], email_available boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  draft public.communication_messages%ROWTYPE;
  recipient_ids uuid[];
  recipients integer;
BEGIN
  PERFORM staff_communications_private.require_message_owner(actor);
  SELECT * INTO draft FROM public.communication_messages WHERE id=target FOR UPDATE;
  IF NOT FOUND OR draft.status <> 'draft' OR draft.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Draft changed. Preview it again.';
  END IF;
  IF draft.notify_by_email AND email_available IS DISTINCT FROM true THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Email is unavailable.';
  END IF;

  WITH added AS (
    INSERT INTO public.communication_message_recipients(message_id,employee_id,staff_user_id,employee_name)
    SELECT target,e.id,e.staff_user_id,e.display_name FROM staff_communications_private.audience(draft) e
    RETURNING employee_id
  )
  SELECT array_agg(employee_id ORDER BY employee_id), count(*) INTO recipient_ids,recipients FROM added;
  IF recipients = 0 OR recipient_ids IS DISTINCT FROM ARRAY(SELECT DISTINCT id FROM unnest(preview_ids) t(id) ORDER BY id) THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Recipients changed. Preview this draft again.';
  END IF;

  IF draft.notify_by_email THEN
    INSERT INTO public.communication_email_deliveries(message_id,employee_id,recipient_email,kind,send_day)
    SELECT target,r.employee_id,e.preferred_email,'message',(now() AT TIME ZONE 'America/Los_Angeles')::date
    FROM public.communication_message_recipients r
    JOIN staff_communications_private.eligible_employees e ON e.id=r.employee_id
    WHERE r.message_id=target AND e.email_notifications;
  END IF;

  UPDATE public.communication_messages SET status='sent',sent_at=now(),updated_at=now(),author_id=actor,
    sender_name=coalesce((SELECT a.name FROM staff_communications_private.staff_accounts a WHERE a.user_id=actor),
      'Pickleball Kingdom Northwest') WHERE id=target;
  RETURN recipients;
END;
$$;

CREATE VIEW staff_communications_private.inbox AS
SELECT r.message_id, r.employee_id, e.staff_user_id AS actor, r.read_at, r.last_opened_at,
       r.acknowledged_at, r.reminded_at, r.archived_at,
       (r.read_at IS NULL OR r.reminded_at > r.last_opened_at) IS TRUE AS unread,
       m.subject, m.body, m.url, m.priority, m.sender_name, m.sent_at, m.requires_acknowledgment
FROM public.communication_message_recipients r
JOIN public.communication_messages m ON m.id=r.message_id AND m.status='sent'
JOIN public.communication_employees e ON e.id=r.employee_id
WHERE e.staff_user_id IS NOT NULL AND (r.staff_user_id IS NULL OR e.staff_user_id=r.staff_user_id);

CREATE FUNCTION public.staff_communication_inbox(actor uuid, archived boolean, target uuid DEFAULT NULL, page_offset integer DEFAULT 0)
RETURNS TABLE(message_id uuid, subject text, body text, url text, priority text, sender_name text, sent_at timestamptz,
  requires_acknowledgment boolean, read_at timestamptz, acknowledged_at timestamptz, reminded_at timestamptz, archived_at timestamptz, unread boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT i.message_id,i.subject,CASE WHEN target IS NOT NULL THEN i.body END,
    CASE WHEN target IS NOT NULL THEN i.url END,i.priority,i.sender_name,i.sent_at,i.requires_acknowledgment,
    i.read_at,i.acknowledged_at,i.reminded_at,i.archived_at,i.unread
  FROM staff_communications_private.inbox i
  WHERE i.actor=$1 AND staff_communications_private.is_message_staff($1)
    AND ((target IS NULL AND $2 = (i.archived_at IS NOT NULL)) OR i.message_id=target)
  ORDER BY i.sent_at DESC,i.message_id LIMIT 30 OFFSET greatest(page_offset,0);
$$;

CREATE FUNCTION public.staff_communication_unread(actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT CASE WHEN staff_communications_private.is_message_staff($1)
    THEN jsonb_build_object('available',true,'count',(SELECT count(*) FROM staff_communications_private.inbox i
      WHERE i.actor=$1 AND i.archived_at IS NULL AND i.unread))
    ELSE jsonb_build_object('available',false,'count',0) END;
$$;

CREATE FUNCTION public.update_staff_communication_receipt(actor uuid, target uuid, operation text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF operation NOT IN ('open','acknowledge','archive','restore')
     OR NOT staff_communications_private.is_message_staff(actor) THEN RETURN false; END IF;
  UPDATE public.communication_message_recipients r
  SET staff_user_id=coalesce(r.staff_user_id,$1),
      read_at=CASE WHEN operation IN ('open','acknowledge') THEN coalesce(r.read_at,now()) ELSE r.read_at END,
      last_opened_at=CASE WHEN operation IN ('open','acknowledge') THEN now() ELSE r.last_opened_at END,
      acknowledged_at=CASE WHEN operation='acknowledge' THEN coalesce(r.acknowledged_at,now()) ELSE r.acknowledged_at END,
      archived_at=CASE operation WHEN 'archive' THEN coalesce(r.archived_at,now()) WHEN 'restore' THEN NULL ELSE r.archived_at END
  FROM staff_communications_private.inbox i
  WHERE r.message_id=target AND i.message_id=r.message_id AND i.employee_id=r.employee_id AND i.actor=$1
    AND (operation <> 'acknowledge' OR i.requires_acknowledgment)
    AND (operation <> 'open' OR i.unread);
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.remind_staff_communication(actor uuid, target uuid, use_email boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Los_Angeles')::date;
  recipients uuid[];
BEGIN
  PERFORM staff_communications_private.require_message_owner(actor);
  IF NOT EXISTS (SELECT 1 FROM public.communication_messages m
    WHERE m.id=target AND m.status='sent' AND m.archived_at IS NULL AND m.requires_acknowledgment FOR UPDATE) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='This message cannot be reminded.';
  END IF;
  WITH reminded AS (
    UPDATE public.communication_message_recipients r SET reminded_at=now(),archived_at=NULL
    FROM staff_communications_private.eligible_employees e
    WHERE r.message_id=target AND r.employee_id=e.id AND r.acknowledged_at IS NULL
      AND (r.staff_user_id IS NULL OR r.staff_user_id=e.staff_user_id)
      AND (r.reminded_at IS NULL OR (r.reminded_at AT TIME ZONE 'America/Los_Angeles')::date < today)
    RETURNING r.employee_id
  )
  SELECT coalesce(array_agg(employee_id),ARRAY[]::uuid[]) INTO recipients FROM reminded;

  IF use_email AND EXISTS (SELECT 1 FROM public.communication_messages WHERE id=target AND notify_by_email) THEN
    INSERT INTO public.communication_email_deliveries(message_id,employee_id,recipient_email,kind,send_day)
    SELECT target,e.id,e.preferred_email,'reminder',today FROM staff_communications_private.eligible_employees e
    WHERE e.id=ANY(recipients) AND e.email_notifications
    ON CONFLICT (message_id,employee_id,kind,send_day) DO NOTHING;
  END IF;
  RETURN cardinality(recipients);
END;
$$;

CREATE FUNCTION public.claim_staff_communication_emails(batch_size integer DEFAULT 8)
RETURNS TABLE(id uuid, lease_id uuid, message_id uuid, recipient_email text, kind text, subject text,
  priority text, sender_name text, requires_acknowledgment boolean, attempts integer, first_attempt_at timestamptz,
  can_send boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.communication_email_deliveries q
  SET submission_status='unconfirmed',last_error='Submission could not be confirmed before the retry window closed.',
      lease_id=NULL,leased_until=NULL
  WHERE q.submission_status IN ('pending','processing') AND q.first_attempt_at <= now() - interval '23 hours'
    AND (q.leased_until IS NULL OR q.leased_until <= now());
  RETURN QUERY
  WITH waiting AS (
    SELECT q.id FROM public.communication_email_deliveries q
    WHERE q.submission_status IN ('pending','processing') AND q.retry_at <= now()
      AND (q.leased_until IS NULL OR q.leased_until <= now())
      AND (q.first_attempt_at IS NULL OR q.first_attempt_at > now() - interval '23 hours')
    ORDER BY q.retry_at,q.id LIMIT least(greatest(batch_size,1),12) FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.communication_email_deliveries q
    SET submission_status='processing',lease_id=gen_random_uuid(),leased_until=now()+interval '3 minutes',
        attempts=q.attempts+1,first_attempt_at=coalesce(q.first_attempt_at,now())
    FROM waiting WHERE q.id=waiting.id RETURNING q.*
  )
  SELECT c.id,c.lease_id,c.message_id,c.recipient_email,c.kind,m.subject,m.priority,m.sender_name,m.requires_acknowledgment,
    c.attempts,c.first_attempt_at,
    (e.id IS NOT NULL AND e.email_notifications AND e.preferred_email=c.recipient_email
      AND (r.staff_user_id IS NULL OR r.staff_user_id=e.staff_user_id)
      AND (c.kind='message' OR (m.archived_at IS NULL AND r.acknowledged_at IS NULL))) IS TRUE
  FROM claimed c JOIN public.communication_messages m ON m.id=c.message_id
  JOIN public.communication_message_recipients r ON r.message_id=c.message_id AND r.employee_id=c.employee_id
  LEFT JOIN staff_communications_private.eligible_employees e ON e.id=c.employee_id;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_communication_audience(uuid,uuid),
  public.send_staff_communication(uuid,uuid,uuid,uuid[],boolean),
  public.staff_communication_inbox(uuid,boolean,uuid,integer), public.staff_communication_unread(uuid),
  public.update_staff_communication_receipt(uuid,uuid,text), public.remind_staff_communication(uuid,uuid,boolean),
  public.claim_staff_communication_emails(integer) FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION public.staff_communication_audience(uuid,uuid),
  public.send_staff_communication(uuid,uuid,uuid,uuid[],boolean),
  public.staff_communication_inbox(uuid,boolean,uuid,integer), public.staff_communication_unread(uuid),
  public.update_staff_communication_receipt(uuid,uuid,text), public.remind_staff_communication(uuid,uuid,boolean),
  public.claim_staff_communication_emails(integer) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
