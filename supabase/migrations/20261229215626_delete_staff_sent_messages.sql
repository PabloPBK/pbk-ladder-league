BEGIN;

-- Deleted messages are withdrawn everywhere, but retain private delivery/receipt history.
ALTER TABLE public.communication_messages
  DROP CONSTRAINT communication_messages_status_check,
  DROP CONSTRAINT communication_messages_check,
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD CONSTRAINT communication_messages_status_check CHECK (status IN ('draft','sent','deleted')),
  ADD CONSTRAINT communication_messages_check CHECK ((status IN ('sent','deleted')) = (sent_at IS NOT NULL)),
  ADD CONSTRAINT communication_messages_deleted_check CHECK ((status = 'deleted') = (deleted_at IS NOT NULL));

CREATE FUNCTION public.delete_staff_sent_message(actor uuid, target uuid, expected_revision uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  sent public.communication_messages%ROWTYPE;
  access text := public.staff_communication_sender_access(actor);
BEGIN
  IF access IS NULL THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Staff communications sending permission required';
  END IF;
  SELECT * INTO sent FROM public.communication_messages m
    WHERE m.id=target AND m.status='sent' AND (access='owner' OR m.author_id=actor) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Message deletion is unavailable';
  END IF;
  IF sent.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE='40001', MESSAGE='Message changed. Reload it before deleting.';
  END IF;

  UPDATE public.communication_messages
    SET status='deleted', deleted_at=now(), deleted_by=actor, updated_at=now(), revision=gen_random_uuid()
    WHERE id=target;
  UPDATE staff_communications_private.station_announcements
    SET retired_at=coalesce(retired_at,now()), revision=gen_random_uuid()
    WHERE message_id=target;
  -- Disable pending/retry work and invalidate outstanding worker leases.
  -- A prior attempted submission can be uncertain, so do not misreport it as never sent.
  UPDATE public.communication_email_deliveries
    SET submission_status=CASE WHEN attempts=0 THEN 'skipped' ELSE 'unconfirmed' END,
      last_error='Message deleted; future submission cancelled.', lease_id=NULL, leased_until=NULL
    WHERE message_id=target AND submission_status IN ('pending','processing');
END;
$$;
REVOKE ALL ON FUNCTION public.delete_staff_sent_message(uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_staff_sent_message(uuid,uuid,uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
