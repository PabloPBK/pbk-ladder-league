BEGIN;

CREATE OR REPLACE FUNCTION public.send_staff_communication(actor uuid, target uuid, expected_revision uuid, preview_ids uuid[], email_available boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  draft public.communication_messages%ROWTYPE;
  recipient_ids uuid[];
  recipients integer;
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
    requires_acknowledgment=(draft.audience_all OR draft.requires_acknowledgment) AND recipients > 0,
    notify_by_email=draft.notify_by_email AND recipients > 0,
    sender_name=coalesce((SELECT a.name FROM staff_communications_private.staff_accounts a WHERE a.user_id=actor),
      'Pickleball Kingdom Northwest') WHERE id=target;
  RETURN recipients;
END;
$$;

-- Only an authorized station can see broadcast headlines. Message bodies and
-- links remain in each recipient's inbox behind the existing PIN or staff login.
CREATE FUNCTION public.staff_message_station_broadcasts(actor uuid)
RETURNS TABLE (id uuid, subject text, priority text, sent_at timestamptz,
  requires_acknowledgment boolean, pending_acknowledgments bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT m.id, m.subject, m.priority, m.sent_at, m.requires_acknowledgment,
    (SELECT count(*) FROM staff_communications_private.station_pending p
      WHERE m.requires_acknowledgment AND p.message_id = m.id AND p.acknowledged_at IS NULL)
  FROM public.communication_messages m
  WHERE staff_communications_private.is_lynnwood_station($1)
    AND m.status = 'sent' AND m.audience_all AND m.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM public.communication_message_recipients r WHERE r.message_id = m.id)
  ORDER BY CASE m.priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 ELSE 2 END,
    m.sent_at DESC, m.id;
$$;

REVOKE ALL ON FUNCTION public.staff_message_station_broadcasts(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_message_station_broadcasts(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
