BEGIN;

ALTER TABLE public.communication_messages
  ADD COLUMN post_to_lynnwood_board boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT communication_message_lynnwood_board_length
    CHECK (NOT post_to_lynnwood_board OR (length(subject) <= 120 AND length(body) <= 1200));

CREATE FUNCTION staff_communications_private.publish_lynnwood_board_on_send()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.staff_message_station_announcement(NEW.author_id, NEW.subject, NEW.body);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION staff_communications_private.publish_lynnwood_board_on_send()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER publish_lynnwood_board_on_send
  AFTER UPDATE OF status ON public.communication_messages
  FOR EACH ROW
  WHEN (OLD.status = 'draft' AND NEW.status = 'sent' AND NEW.post_to_lynnwood_board)
  EXECUTE FUNCTION staff_communications_private.publish_lynnwood_board_on_send();

NOTIFY pgrst, 'reload schema';
COMMIT;
