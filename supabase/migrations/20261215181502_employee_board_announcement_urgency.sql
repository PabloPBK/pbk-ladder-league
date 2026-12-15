BEGIN;

ALTER TABLE staff_communications_private.station_announcements
  ADD COLUMN urgency text NOT NULL DEFAULT 'normal' CHECK (urgency IN ('low', 'normal', 'important', 'urgent'));

CREATE OR REPLACE VIEW staff_communications_private.station_active_announcements AS
SELECT id, title, body, posted_at, expires_at, urgency
FROM staff_communications_private.station_announcements
WHERE retired_at IS NULL AND (expires_at IS NULL OR expires_at > now());

CREATE FUNCTION public.staff_message_station_announcement_with_urgency(actor uuid, title text,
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
      to_jsonb(a) || jsonb_build_object('can_remove', manages_board OR (post.author_id = actor) IS TRUE)
      ORDER BY array_position(ARRAY['urgent', 'important', 'normal', 'low'], a.urgency), a.posted_at DESC, a.id
    ), '[]'::jsonb)
    FROM staff_communications_private.station_active_announcements a
    JOIN staff_communications_private.station_announcements post ON post.id = a.id);
END;
$$;

REVOKE ALL ON FUNCTION public.staff_message_station_announcement_with_urgency(uuid,text,text,integer,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_message_station_announcement_with_urgency(uuid,text,text,integer,uuid,text) TO service_role;

-- Keep existing reads, removals and older callers working with the default level.
CREATE OR REPLACE FUNCTION public.staff_message_station_announcement(actor uuid, title text DEFAULT NULL,
  body text DEFAULT NULL, display_days integer DEFAULT NULL, retire_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.staff_message_station_announcement_with_urgency($1, $2, $3, $4, $5, 'normal');
$$;

CREATE OR REPLACE FUNCTION public.staff_message_station_home(actor uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'employees', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', e.user_id, 'name', e.display_name,
        'pinReady', EXISTS (SELECT 1 FROM staff_communications_private.station_pins pin WHERE pin.employee_id = e.user_id))
        ORDER BY e.display_name, e.user_id)
      FROM staff_communications_private.station_employees e
      WHERE EXISTS (SELECT 1 FROM staff_communications_private.station_pending p WHERE p.actor = e.user_id)
    ), '[]'::jsonb),
    'announcements', coalesce((
      SELECT jsonb_agg(to_jsonb(a) ORDER BY array_position(ARRAY['urgent', 'important', 'normal', 'low'], a.urgency), a.posted_at DESC, a.id)
      FROM staff_communications_private.station_active_announcements a
    ), '[]'::jsonb)
  ) WHERE staff_communications_private.is_lynnwood_station(actor);
$$;

CREATE OR REPLACE FUNCTION staff_communications_private.publish_lynnwood_board_on_send()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM public.staff_message_station_announcement_with_urgency(
    NEW.author_id, NEW.subject, NEW.body, NEW.lynnwood_board_display_days, NULL, NEW.priority
  );
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
