BEGIN;

ALTER TABLE public.communication_messages
  ADD COLUMN lynnwood_board_display_days integer,
  ADD CONSTRAINT communication_message_lynnwood_board_duration
    CHECK (lynnwood_board_display_days IS NULL OR (post_to_lynnwood_board AND lynnwood_board_display_days IN (1, 7)));

CREATE OR REPLACE FUNCTION staff_communications_private.publish_lynnwood_board_on_send()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.staff_message_station_announcement(
    NEW.author_id, NEW.subject, NEW.body, NEW.lynnwood_board_display_days
  );
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
