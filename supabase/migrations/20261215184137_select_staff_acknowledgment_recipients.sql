BEGIN;

ALTER TABLE public.communication_messages
  ADD COLUMN acknowledgment_mode text CHECK (acknowledgment_mode IN ('none','all','selected')),
  ADD COLUMN acknowledgment_employees uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.communication_message_recipients ADD COLUMN requires_acknowledgment boolean;

CREATE FUNCTION staff_communications_private.check_acknowledgment_selection(mode text, selected uuid[], recipients uuid[])
RETURNS void LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $$
BEGIN
  IF mode IS NULL OR mode NOT IN ('none','all','selected') OR
    (mode = 'selected' AND (coalesce(cardinality(selected), 0) = 0 OR NOT selected <@ recipients)) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Choose acknowledgment employees from the message recipients.';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION staff_communications_private.check_acknowledgment_selection(text,uuid[],uuid[])
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE VIEW staff_communications_private.inbox AS
SELECT r.message_id, r.employee_id, e.staff_user_id AS actor, r.read_at, r.last_opened_at,
       r.acknowledged_at, r.reminded_at, r.archived_at,
       (r.read_at IS NULL OR r.reminded_at > r.last_opened_at) IS TRUE AS unread,
       m.subject, m.body, m.url, m.priority, m.sender_name, m.sent_at, coalesce(r.requires_acknowledgment, m.requires_acknowledgment) AS requires_acknowledgment
FROM public.communication_message_recipients r
JOIN public.communication_messages m ON m.id=r.message_id AND m.status='sent'
JOIN public.communication_employees e ON e.id=r.employee_id
WHERE e.staff_user_id IS NOT NULL AND (r.staff_user_id IS NULL OR e.staff_user_id=r.staff_user_id);

CREATE OR REPLACE FUNCTION public.staff_communication_inbox(actor uuid, archived boolean, target uuid DEFAULT NULL, page_offset integer DEFAULT 0)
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
  ORDER BY (i.requires_acknowledgment AND i.acknowledged_at IS NULL) DESC, i.sent_at DESC,i.message_id LIMIT 30 OFFSET greatest(page_offset,0);
$$;

CREATE OR REPLACE FUNCTION public.send_staff_communication(actor uuid, target uuid, expected_revision uuid, preview_ids uuid[], email_available boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  draft public.communication_messages%ROWTYPE;
  recipient_ids uuid[];
  recipients integer;
  acknowledgment text;
  access text := public.staff_communication_sender_access(actor);
BEGIN
  IF access IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff communications sending permission required';
  END IF;
  SELECT * INTO draft FROM public.communication_messages WHERE id=target AND (access='owner' OR author_id=actor) FOR UPDATE;
  IF NOT FOUND OR draft.status <> 'draft' OR draft.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Draft changed. Preview it again.';
  END IF;

  WITH added AS (
    INSERT INTO public.communication_message_recipients(message_id,employee_id,staff_user_id,employee_name)
    SELECT target,e.id,e.staff_user_id,e.display_name FROM staff_communications_private.audience(draft) e
    RETURNING employee_id
  )
  SELECT coalesce(array_agg(employee_id ORDER BY employee_id), ARRAY[]::uuid[]), count(*)
  INTO recipient_ids,recipients FROM added;
  IF preview_ids IS NULL OR recipient_ids IS DISTINCT FROM ARRAY(SELECT DISTINCT id FROM unnest(preview_ids) t(id) ORDER BY id) THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Recipients changed. Preview this draft again.';
  END IF;

  acknowledgment := coalesce(draft.acknowledgment_mode,
    CASE WHEN draft.audience_all OR draft.requires_acknowledgment THEN 'all' ELSE 'none' END);
  PERFORM staff_communications_private.check_acknowledgment_selection(
    acknowledgment, draft.acknowledgment_employees, recipient_ids
  );
  UPDATE public.communication_message_recipients r
    SET requires_acknowledgment = acknowledgment = 'all'
      OR (acknowledgment = 'selected' AND r.employee_id = ANY(draft.acknowledgment_employees))
    WHERE r.message_id = target;

  IF recipients = 0 AND NOT draft.post_to_lynnwood_board THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='No message destination selected.';
  END IF;

  IF recipients > 0 AND draft.notify_by_email THEN
    IF email_available IS DISTINCT FROM true THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Email is unavailable.';
    END IF;
    INSERT INTO public.communication_email_deliveries(message_id,employee_id,recipient_email,kind,send_day)
    SELECT target,r.employee_id,e.preferred_email,'message',(now() AT TIME ZONE 'America/Los_Angeles')::date
    FROM public.communication_message_recipients r
    JOIN staff_communications_private.eligible_employees e ON e.id=r.employee_id
    WHERE r.message_id=target AND e.email_notifications;
  END IF;

  UPDATE public.communication_messages SET status='sent',sent_at=now(),updated_at=now(),author_id=actor,
    requires_acknowledgment=acknowledgment <> 'none' AND recipients > 0,
    notify_by_email=draft.notify_by_email AND recipients > 0,
    sender_name=coalesce((SELECT a.name FROM staff_communications_private.staff_accounts a WHERE a.user_id=actor),
      'Pickleball Kingdom Northwest') WHERE id=target;
  RETURN recipients;
END;
$$;

CREATE OR REPLACE FUNCTION public.remind_staff_communication(actor uuid, target uuid, use_email boolean)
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
      AND coalesce(r.requires_acknowledgment, true)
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

CREATE OR REPLACE FUNCTION public.claim_staff_communication_emails(batch_size integer DEFAULT 8)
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
  SELECT c.id,c.lease_id,c.message_id,c.recipient_email,c.kind,m.subject,m.priority,m.sender_name,coalesce(r.requires_acknowledgment,m.requires_acknowledgment),
    c.attempts,c.first_attempt_at,
    (e.id IS NOT NULL AND e.email_notifications AND e.preferred_email=c.recipient_email
      AND (r.staff_user_id IS NULL OR r.staff_user_id=e.staff_user_id)
      AND (c.kind='message' OR (m.archived_at IS NULL AND r.acknowledged_at IS NULL AND coalesce(r.requires_acknowledgment,m.requires_acknowledgment)))) IS TRUE
  FROM claimed c JOIN public.communication_messages m ON m.id=c.message_id
  JOIN public.communication_message_recipients r ON r.message_id=c.message_id AND r.employee_id=c.employee_id
  LEFT JOIN staff_communications_private.eligible_employees e ON e.id=c.employee_id;
END;
$$;

CREATE FUNCTION public.edit_staff_sent_message_with_acknowledgments(actor uuid, target uuid, expected_revision uuid,
  new_subject text, new_body text, new_url text, new_priority text, new_acknowledgment_mode text,
  new_acknowledgment_employees uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  sent public.communication_messages%ROWTYPE;
  recipient_ids uuid[];
  selected uuid[] := CASE WHEN new_acknowledgment_mode = 'selected' THEN new_acknowledgment_employees ELSE '{}' END;
BEGIN
  PERFORM public.edit_staff_sent_message(actor, target, expected_revision, new_subject, new_body, new_url, new_priority);
  SELECT * INTO STRICT sent FROM public.communication_messages m WHERE m.id = target;
  SELECT coalesce(array_agg(r.employee_id), '{}') INTO recipient_ids
    FROM public.communication_message_recipients r WHERE r.message_id = target;
  PERFORM staff_communications_private.check_acknowledgment_selection(new_acknowledgment_mode, selected, recipient_ids);
  IF (sent.acknowledgment_mode, sent.acknowledgment_employees)
    IS NOT DISTINCT FROM (new_acknowledgment_mode, selected) THEN RETURN; END IF;

  INSERT INTO staff_communications_private.content_edits (actor, message_id, previous_content)
    VALUES (actor, target, jsonb_build_object('acknowledgment_mode', sent.acknowledgment_mode,
      'acknowledgment_employees', sent.acknowledgment_employees, 'requires_acknowledgment', sent.requires_acknowledgment));
  UPDATE public.communication_message_recipients r
    SET requires_acknowledgment = new_acknowledgment_mode = 'all'
        OR (new_acknowledgment_mode = 'selected' AND r.employee_id = ANY(selected)),
      archived_at = CASE WHEN NOT coalesce(r.requires_acknowledgment, sent.requires_acknowledgment)
        AND r.acknowledged_at IS NULL AND (new_acknowledgment_mode = 'all'
          OR (new_acknowledgment_mode = 'selected' AND r.employee_id = ANY(selected))) THEN NULL ELSE r.archived_at END
    WHERE r.message_id = target;
  UPDATE public.communication_messages
    SET acknowledgment_mode = new_acknowledgment_mode, acknowledgment_employees = selected,
      requires_acknowledgment = new_acknowledgment_mode <> 'none' AND cardinality(recipient_ids) > 0,
      updated_at = now(), revision = gen_random_uuid()
    WHERE id = target;
END;
$$;
REVOKE ALL ON FUNCTION public.edit_staff_sent_message_with_acknowledgments(uuid,uuid,uuid,text,text,text,text,text,uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_staff_sent_message_with_acknowledgments(uuid,uuid,uuid,text,text,text,text,text,uuid[]) TO service_role;

ALTER TABLE public.communication_employees
  ADD COLUMN secondary_email text CHECK (secondary_email IS NULL OR (
    char_length(secondary_email) <= 254 AND secondary_email = lower(btrim(secondary_email))
    AND secondary_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    AND secondary_email <> preferred_email
  ));

NOTIFY pgrst, 'reload schema';
COMMIT;
