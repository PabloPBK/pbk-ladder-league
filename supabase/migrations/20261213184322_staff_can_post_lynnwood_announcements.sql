BEGIN;

CREATE OR REPLACE FUNCTION public.staff_message_station_announcement(actor uuid, title text DEFAULT NULL,
  body text DEFAULT NULL, display_days integer DEFAULT NULL, retire_id uuid DEFAULT NULL)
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
    INSERT INTO staff_communications_private.station_announcements (author_id, title, body, expires_at)
    VALUES (actor, btrim(title), btrim(body), now() + make_interval(days => display_days));
  END IF;

  RETURN (SELECT coalesce(jsonb_agg(
      to_jsonb(a) || jsonb_build_object('can_remove', manages_board OR (post.author_id = actor) IS TRUE)
      ORDER BY a.posted_at DESC, a.id
    ), '[]'::jsonb)
    FROM staff_communications_private.station_active_announcements a
    JOIN staff_communications_private.station_announcements post ON post.id = a.id);
END;
$$;

COMMIT;
