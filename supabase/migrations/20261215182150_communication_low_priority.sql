BEGIN;

ALTER TABLE public.communication_messages
  DROP CONSTRAINT communication_messages_priority_check,
  ADD CONSTRAINT communication_messages_priority_check CHECK (priority IN ('low','normal','important','urgent'));

CREATE OR REPLACE FUNCTION public.staff_message_station_broadcasts(actor uuid)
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
  ORDER BY CASE m.priority WHEN 'urgent' THEN 0 WHEN 'important' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END,
    m.sent_at DESC, m.id;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
