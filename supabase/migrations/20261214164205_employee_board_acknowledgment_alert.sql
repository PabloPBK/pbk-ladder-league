BEGIN;

CREATE FUNCTION public.staff_message_board_acknowledgments(actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  WITH viewer AS (
    SELECT staff_communications_private.is_message_staff($1) AS personal,
      staff_communications_private.is_lynnwood_station($1) AS station
  ), pending AS (
    SELECT i.actor, i.message_id, i.sent_at
    FROM staff_communications_private.inbox i
    JOIN public.communication_messages m ON m.id = i.message_id
    WHERE m.audience_all AND i.requires_acknowledgment AND i.acknowledged_at IS NULL
  )
  SELECT jsonb_build_object(
    'count', (
      SELECT count(DISTINCT p.message_id)
      FROM pending p
      WHERE (v.personal AND p.actor = $1) OR EXISTS (
        SELECT 1 FROM staff_communications_private.station_employees e WHERE e.user_id = p.actor
      )
    ),
    'messageId', (
      SELECT p.message_id FROM pending p
      WHERE v.personal AND p.actor = $1 ORDER BY p.sent_at DESC, p.message_id LIMIT 1
    )
  )
  FROM viewer v WHERE v.personal OR v.station;
$$;

REVOKE ALL ON FUNCTION public.staff_message_board_acknowledgments(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_message_board_acknowledgments(uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
