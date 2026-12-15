BEGIN;

ALTER TABLE staff_communications_private.station_announcements
  ADD COLUMN revision uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN message_id uuid UNIQUE REFERENCES public.communication_messages(id) ON DELETE SET NULL;

WITH matches AS (
  SELECT a.id AS announcement_id, m.id AS message_id,
    count(*) OVER (PARTITION BY a.id) AS announcement_matches,
    count(*) OVER (PARTITION BY m.id) AS message_matches
  FROM staff_communications_private.station_announcements a
  JOIN public.communication_messages m ON m.post_to_lynnwood_board AND m.status = 'sent'
    AND a.author_id = m.author_id AND a.posted_at = m.sent_at
    AND a.title = m.subject AND a.body = m.body
)
UPDATE staff_communications_private.station_announcements a SET message_id = x.message_id
FROM matches x
WHERE a.id = x.announcement_id AND x.announcement_matches = 1 AND x.message_matches = 1;

CREATE TABLE staff_communications_private.content_edits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  message_id uuid,
  announcement_id uuid,
  previous_content jsonb NOT NULL,
  edited_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((message_id IS NULL) <> (announcement_id IS NULL))
);
ALTER TABLE staff_communications_private.content_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_communications_private.content_edits FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION staff_communications_private.publish_lynnwood_board_on_send()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT staff_communications_private.is_message_staff(NEW.author_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An individual staff account is required';
  END IF;
  INSERT INTO staff_communications_private.station_announcements (author_id, title, body, expires_at, urgency, message_id)
  VALUES (NEW.author_id, NEW.subject, NEW.body, now() + make_interval(days => NEW.lynnwood_board_display_days), NEW.priority, NEW.id);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_message_station_announcement_with_urgency(actor uuid, title text,
  body text, display_days integer, retire_id uuid, urgency_level text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  manages_board boolean;
BEGIN
  IF NOT staff_communications_private.is_message_staff(actor) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An individual staff account is required';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.staff_lifecycle_owner o JOIN auth.users u ON u.id = o.owner_id
    WHERE o.owner_id = actor AND u.raw_app_meta_data->>'operations_role' IS DISTINCT FROM 'front_desk'
  ) INTO manages_board;

  IF retire_id IS NOT NULL THEN
    UPDATE staff_communications_private.station_announcements AS post SET retired_at = now()
    WHERE post.id = retire_id AND post.retired_at IS NULL AND (manages_board OR post.author_id = actor);
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Announcement removal is unavailable';
    END IF;
  ELSIF title IS NOT NULL AND body IS NOT NULL THEN
    IF display_days IS NOT NULL AND display_days NOT IN (1, 7) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid display duration';
    END IF;
    IF urgency_level IS NULL OR urgency_level NOT IN ('low', 'normal', 'important', 'urgent') THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid urgency level';
    END IF;
    INSERT INTO staff_communications_private.station_announcements (author_id, title, body, expires_at, urgency)
    VALUES (actor, btrim(title), btrim(body), now() + make_interval(days => display_days), urgency_level);
  END IF;

  RETURN (SELECT coalesce(jsonb_agg(
      to_jsonb(a) || jsonb_build_object(
        'can_remove', manages_board OR (post.author_id = actor) IS TRUE,
        'revision', post.revision, 'message_id', post.message_id
      )
      ORDER BY array_position(ARRAY['urgent', 'important', 'normal', 'low'], a.urgency), a.posted_at DESC, a.id
    ), '[]'::jsonb)
    FROM staff_communications_private.station_active_announcements a
    JOIN staff_communications_private.station_announcements post ON post.id = a.id);
END;
$$;

CREATE FUNCTION public.edit_staff_board_announcement(actor uuid, target uuid, expected_revision uuid,
  new_title text, new_body text, new_urgency text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  post staff_communications_private.station_announcements%ROWTYPE;
BEGIN
  IF NOT staff_communications_private.is_message_staff(actor) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An individual staff account is required';
  END IF;
  SELECT * INTO post FROM staff_communications_private.station_announcements a
    WHERE a.id = target AND a.retired_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > now()) FOR UPDATE;
  IF NOT FOUND OR post.message_id IS NOT NULL OR
    (post.author_id IS DISTINCT FROM actor AND public.staff_communication_sender_access(actor) IS DISTINCT FROM 'owner') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Announcement editing is unavailable';
  END IF;
  IF post.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'Announcement changed. Reopen the editor.';
  END IF;
  IF (post.title, post.body, post.urgency) IS NOT DISTINCT FROM (new_title, new_body, new_urgency) THEN RETURN; END IF;
  INSERT INTO staff_communications_private.content_edits (actor, announcement_id, previous_content)
  VALUES (actor, target, jsonb_build_object('title', post.title, 'body', post.body, 'urgency', post.urgency));
  UPDATE staff_communications_private.station_announcements
    SET title = new_title, body = new_body, urgency = new_urgency, revision = gen_random_uuid() WHERE id = target;
END;
$$;

CREATE FUNCTION public.edit_staff_sent_message(actor uuid, target uuid, expected_revision uuid,
  new_subject text, new_body text, new_url text, new_priority text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  sent public.communication_messages%ROWTYPE;
  access text := public.staff_communication_sender_access(actor);
BEGIN
  IF access IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Staff communications sending permission required';
  END IF;
  SELECT * INTO sent FROM public.communication_messages m WHERE m.id = target AND m.status = 'sent'
    AND m.archived_at IS NULL AND (access = 'owner' OR m.author_id = actor) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Message editing is unavailable';
  END IF;
  IF sent.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION USING ERRCODE = '40001', MESSAGE = 'Message changed. Reopen the editor.';
  END IF;
  IF (sent.subject, sent.body, sent.url, sent.priority) IS NOT DISTINCT FROM
    (new_subject, new_body, new_url, new_priority) THEN RETURN; END IF;
  INSERT INTO staff_communications_private.content_edits (actor, message_id, previous_content)
  VALUES (actor, target, jsonb_build_object('subject', sent.subject, 'body', sent.body, 'url', sent.url, 'priority', sent.priority));
  UPDATE public.communication_messages
    SET subject = new_subject, body = new_body, url = new_url, priority = new_priority,
      revision = gen_random_uuid(), updated_at = now() WHERE id = target;
  UPDATE staff_communications_private.station_announcements
    SET title = new_subject, body = new_body, urgency = new_priority, revision = gen_random_uuid()
    WHERE message_id = target;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_staff_board_announcement(uuid,uuid,uuid,text,text,text),
  public.edit_staff_sent_message(uuid,uuid,uuid,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.edit_staff_board_announcement(uuid,uuid,uuid,text,text,text),
  public.edit_staff_sent_message(uuid,uuid,uuid,text,text,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
