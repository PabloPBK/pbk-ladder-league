BEGIN;

CREATE FUNCTION staff_communications_private.valid_response_options(options text[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
  SELECT cardinality(options) = 0 OR (
    cardinality(options) = 3 AND array_ndims(options) = 1 AND array_lower(options,1) = 1
    AND (SELECT count(*) = 3 AND count(DISTINCT lower(btrim(option))) = 3
      AND bool_and(option IS NOT NULL AND char_length(option) BETWEEN 1 AND 60
        AND option = btrim(option) AND option !~ '[[:cntrl:]]')
      FROM unnest(options) AS item(option))
  );
$$;
REVOKE ALL ON FUNCTION staff_communications_private.valid_response_options(text[]) FROM PUBLIC, anon, authenticated, service_role;
-- The service role saves drafts via the table, so permit the constraint's non-privileged validator.
GRANT EXECUTE ON FUNCTION staff_communications_private.valid_response_options(text[]) TO service_role;

ALTER TABLE public.communication_messages ADD COLUMN response_options text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.communication_messages ADD CONSTRAINT communication_messages_response_options_check
  CHECK (staff_communications_private.valid_response_options(response_options));
ALTER TABLE public.communication_message_recipients
  ADD COLUMN response_choice smallint CHECK (response_choice BETWEEN 1 AND 3),
  ADD COLUMN responded_at timestamptz,
  ADD CONSTRAINT communication_recipient_response_pair CHECK ((response_choice IS NULL) = (responded_at IS NULL));

-- Freeze option meanings once sent; a poll must have actual recipients, not just a public board post.
CREATE FUNCTION staff_communications_private.guard_response_options()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'sent' AND NEW.response_options IS DISTINCT FROM OLD.response_options THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Response choices cannot change after sending.';
  END IF;
  IF NEW.status = 'sent' AND cardinality(NEW.response_options) = 3 AND
      NOT EXISTS (SELECT 1 FROM public.communication_message_recipients r WHERE r.message_id=NEW.id) THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Response messages require at least one recipient.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION staff_communications_private.guard_response_options() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER guard_communication_response_options BEFORE INSERT OR UPDATE OF status, response_options
ON public.communication_messages FOR EACH ROW EXECUTE FUNCTION staff_communications_private.guard_response_options();

CREATE FUNCTION public.staff_communication_inbox_with_responses(actor uuid, archived boolean, target uuid DEFAULT NULL, page_offset integer DEFAULT 0)
RETURNS TABLE(message_id uuid, subject text, body text, url text, priority text, sender_name text, sent_at timestamptz,
  requires_acknowledgment boolean, read_at timestamptz, acknowledged_at timestamptz, reminded_at timestamptz,
  archived_at timestamptz, unread boolean, response_options text[], response_choice smallint, responded_at timestamptz, response_closed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT i.message_id,i.subject,CASE WHEN target IS NOT NULL THEN i.body END,
    CASE WHEN target IS NOT NULL THEN i.url END,i.priority,i.sender_name,i.sent_at,i.requires_acknowledgment,
    i.read_at,i.acknowledged_at,i.reminded_at,i.archived_at,i.unread,
    m.response_options,r.response_choice,r.responded_at,m.archived_at IS NOT NULL
  FROM staff_communications_private.inbox i
  JOIN public.communication_messages m ON m.id=i.message_id
  JOIN public.communication_message_recipients r ON r.message_id=i.message_id AND r.employee_id=i.employee_id
  WHERE i.actor=$1 AND staff_communications_private.is_message_staff($1)
    AND ((target IS NULL AND $2 = (i.archived_at IS NOT NULL)) OR i.message_id=target)
  ORDER BY (cardinality(m.response_options)=3 AND r.response_choice IS NULL AND m.archived_at IS NULL) DESC,
    (i.requires_acknowledgment AND i.acknowledged_at IS NULL) DESC, i.sent_at DESC,i.message_id
  LIMIT 30 OFFSET greatest(page_offset,0);
$$;

CREATE FUNCTION public.respond_staff_communication(actor uuid, target uuid, choice integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF choice IS NULL OR choice NOT BETWEEN 1 AND 3 OR NOT staff_communications_private.is_message_staff(actor)
    THEN RETURN false; END IF;
  -- Serialize against closing or archiving the sent message. Choices are immutable after send.
  PERFORM 1 FROM public.communication_messages m WHERE m.id=target AND m.status='sent'
    AND m.archived_at IS NULL AND cardinality(m.response_options)=3 FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.communication_message_recipients r
    SET staff_user_id=coalesce(r.staff_user_id,$1), read_at=coalesce(r.read_at,now()), last_opened_at=now(),
      response_choice=choice, responded_at=CASE WHEN r.response_choice IS DISTINCT FROM choice THEN now() ELSE r.responded_at END,
      acknowledged_at=CASE WHEN i.requires_acknowledgment THEN coalesce(r.acknowledged_at,now()) ELSE r.acknowledged_at END
    FROM staff_communications_private.inbox i
    WHERE r.message_id=target AND r.message_id=i.message_id AND r.employee_id=i.employee_id AND i.actor=$1;
  RETURN FOUND;
END;
$$;

-- A poll remains pending on the PIN station until an answer is chosen, even after it is read.
CREATE OR REPLACE VIEW staff_communications_private.station_pending AS
SELECT i.actor, i.message_id, i.subject, i.unread, i.sent_at, i.requires_acknowledgment, i.acknowledged_at,
  (cardinality(m.response_options)=3 AND r.response_choice IS NULL AND m.archived_at IS NULL) AS response_pending
FROM staff_communications_private.inbox i
JOIN staff_communications_private.station_employees e ON e.user_id=i.actor
JOIN public.communication_messages m ON m.id=i.message_id
JOIN public.communication_message_recipients r ON r.message_id=i.message_id AND r.employee_id=i.employee_id
WHERE (i.archived_at IS NULL AND i.unread) OR (i.requires_acknowledgment AND i.acknowledged_at IS NULL)
  OR (cardinality(m.response_options)=3 AND r.response_choice IS NULL AND m.archived_at IS NULL);

CREATE FUNCTION public.staff_message_station_message_with_response(actor uuid, session_token text, message uuid, acknowledge boolean, choice integer DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  employee uuid := public.staff_message_station_session(actor, session_token);
  receipt jsonb;
BEGIN
  IF employee IS NULL THEN RETURN jsonb_build_object('locked', true); END IF;
  SELECT to_jsonb(i) INTO receipt FROM public.staff_communication_inbox_with_responses(employee,false,message,0) i;
  IF receipt IS NULL THEN RETURN jsonb_build_object('error','Message unavailable.'); END IF;
  IF choice IS NOT NULL THEN
    IF NOT public.respond_staff_communication(employee,message,choice) THEN
      RETURN jsonb_build_object('error','This response is unavailable or closed.');
    END IF;
  ELSIF acknowledge THEN
    IF (receipt->>'requires_acknowledgment')::boolean IS NOT TRUE THEN
      RETURN jsonb_build_object('error','This message does not require acknowledgment.');
    END IF;
    PERFORM public.update_staff_communication_receipt(employee,message,'acknowledge');
  ELSE
    PERFORM public.update_staff_communication_receipt(employee,message,'open');
  END IF;
  SELECT to_jsonb(i) INTO receipt FROM public.staff_communication_inbox_with_responses(employee,false,message,0) i;
  IF receipt IS NULL THEN RETURN jsonb_build_object('locked',true); END IF;
  RETURN jsonb_build_object('message',receipt,'messages',public.staff_message_station_pending(actor,session_token));
END;
$$;

REVOKE ALL ON FUNCTION public.staff_communication_inbox_with_responses(uuid,boolean,uuid,integer),
  public.respond_staff_communication(uuid,uuid,integer),
  public.staff_message_station_message_with_response(uuid,text,uuid,boolean,integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_communication_inbox_with_responses(uuid,boolean,uuid,integer),
  public.respond_staff_communication(uuid,uuid,integer),
  public.staff_message_station_message_with_response(uuid,text,uuid,boolean,integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
