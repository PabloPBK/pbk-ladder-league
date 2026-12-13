BEGIN;

CREATE TABLE staff_communications_private.station_pins (
  employee_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pin_hash text NOT NULL
);
CREATE TABLE staff_communications_private.station_attempts (
  station_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL,
  PRIMARY KEY (station_id, employee_id)
);
CREATE TABLE staff_communications_private.station_sessions (
  station_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token_hash bytea NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE staff_communications_private.station_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 1200),
  posted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  retired_at timestamptz
);

ALTER TABLE staff_communications_private.station_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_communications_private.station_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_communications_private.station_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_communications_private.station_announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON staff_communications_private.station_pins, staff_communications_private.station_attempts,
  staff_communications_private.station_sessions, staff_communications_private.station_announcements
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION staff_communications_private.is_lynnwood_station(actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM staff_communications_private.staff_accounts a JOIN auth.users u ON u.id = a.user_id
    WHERE a.user_id = actor AND a.email = 'info@pickleballkingdomlynnwood.com' AND a.status = 'shared'
      AND 'lynnwood' = ANY(a.facilities) AND (u.banned_until IS NULL OR u.banned_until <= now())
      AND NOT EXISTS (SELECT 1 FROM public.staff_account_suspensions s WHERE s.user_id = actor)
  );
$$;

CREATE VIEW staff_communications_private.station_employees AS
SELECT a.user_id, e.display_name
FROM staff_communications_private.staff_accounts a
JOIN staff_communications_private.eligible_employees e ON e.staff_user_id = a.user_id
WHERE a.status = 'confirmed' AND 'lynnwood' = ANY(a.facilities);

CREATE VIEW staff_communications_private.station_pending AS
SELECT i.actor, i.message_id, i.subject, i.unread, i.sent_at, i.requires_acknowledgment, i.acknowledged_at
FROM staff_communications_private.inbox i
JOIN staff_communications_private.station_employees e ON e.user_id = i.actor
WHERE (i.archived_at IS NULL AND i.unread) OR (i.requires_acknowledgment AND i.acknowledged_at IS NULL);

CREATE VIEW staff_communications_private.station_active_announcements AS
SELECT id, title, body, posted_at, expires_at
FROM staff_communications_private.station_announcements
WHERE retired_at IS NULL AND (expires_at IS NULL OR expires_at > now());

REVOKE ALL ON FUNCTION staff_communications_private.is_lynnwood_station(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON staff_communications_private.station_employees, staff_communications_private.station_pending,
  staff_communications_private.station_active_announcements FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.staff_message_station_home(actor uuid)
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
      SELECT jsonb_agg(to_jsonb(a) ORDER BY a.posted_at DESC, a.id)
      FROM staff_communications_private.station_active_announcements a
    ), '[]'::jsonb)
  ) WHERE staff_communications_private.is_lynnwood_station(actor);
$$;

CREATE FUNCTION public.staff_message_station_pin(actor uuid, new_pin text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM staff_communications_private.station_employees e WHERE e.user_id = actor) THEN
    RETURN NULL;
  END IF;
  IF new_pin IS NOT NULL THEN
    IF new_pin !~ '^[0-9]{6}$' THEN RETURN NULL; END IF;
    INSERT INTO staff_communications_private.station_pins (employee_id, pin_hash)
    VALUES (actor, extensions.crypt(new_pin, extensions.gen_salt('bf', 10)))
    ON CONFLICT (employee_id) DO UPDATE SET pin_hash = EXCLUDED.pin_hash;
    DELETE FROM staff_communications_private.station_sessions WHERE employee_id = actor;
  END IF;
  RETURN jsonb_build_object('configured', EXISTS (
    SELECT 1 FROM staff_communications_private.station_pins WHERE employee_id = actor));
END;
$$;

CREATE FUNCTION public.staff_message_station_unlock(actor uuid, employee uuid, pin text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  stored_hash text;
  session_token text;
  moment timestamptz := statement_timestamp();
BEGIN
  IF NOT staff_communications_private.is_lynnwood_station(actor)
    OR pin IS NULL OR pin !~ '^[0-9]{6}$' OR NOT EXISTS (
      SELECT 1 FROM staff_communications_private.station_pending p WHERE p.actor = employee
    ) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text, 0));
  SELECT pin_hash INTO stored_hash FROM staff_communications_private.station_pins
  WHERE employee_id = employee FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM staff_communications_private.station_attempts a
    WHERE a.station_id = actor AND a.employee_id = employee
      AND a.window_start > moment - interval '15 minutes' AND a.attempts >= 5
  ) OR (
    SELECT coalesce(sum(a.attempts), 0) FROM staff_communications_private.station_attempts a
    WHERE a.station_id = actor AND a.window_start > moment - interval '15 minutes'
  ) >= 25 THEN RETURN NULL; END IF;
  IF extensions.crypt(pin, stored_hash) IS DISTINCT FROM stored_hash THEN
    INSERT INTO staff_communications_private.station_attempts AS a (station_id, employee_id, window_start, attempts)
    VALUES (actor, employee, moment, 1)
    ON CONFLICT (station_id, employee_id) DO UPDATE SET
      window_start = CASE WHEN a.window_start <= moment - interval '15 minutes' THEN moment ELSE a.window_start END,
      attempts = CASE WHEN a.window_start <= moment - interval '15 minutes' THEN 1 ELSE a.attempts + 1 END;
    RETURN NULL;
  END IF;
  DELETE FROM staff_communications_private.station_attempts WHERE station_id = actor AND employee_id = employee;
  session_token := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO staff_communications_private.station_sessions (station_id, employee_id, token_hash, expires_at)
  VALUES (actor, employee, extensions.digest(session_token, 'sha256'), moment + interval '2 minutes')
  ON CONFLICT (station_id) DO UPDATE SET employee_id = EXCLUDED.employee_id,
    token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at;
  RETURN session_token;
END;
$$;

CREATE FUNCTION public.staff_message_station_session(actor uuid, session_token text, lock_session boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  employee uuid;
BEGIN
  IF NOT staff_communications_private.is_lynnwood_station(actor)
    OR session_token IS NULL OR session_token !~ '^[0-9a-f]{64}$' THEN RETURN NULL; END IF;
  IF lock_session THEN
    DELETE FROM staff_communications_private.station_sessions s
    WHERE s.station_id = actor AND s.token_hash = extensions.digest(session_token, 'sha256');
    RETURN NULL;
  END IF;
  SELECT s.employee_id INTO employee FROM staff_communications_private.station_sessions s
  JOIN staff_communications_private.station_employees e ON e.user_id = s.employee_id
  WHERE s.station_id = actor AND s.token_hash = extensions.digest(session_token, 'sha256') AND s.expires_at > now()
  FOR SHARE OF s;
  RETURN employee;
END;
$$;

CREATE FUNCTION public.staff_message_station_pending(actor uuid, session_token text)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
  WITH session_employee AS MATERIALIZED (
    SELECT public.staff_message_station_session($1, $2) AS id
  )
  SELECT coalesce(jsonb_agg(to_jsonb(p) - 'actor' ORDER BY p.sent_at DESC, p.message_id), '[]'::jsonb)
  FROM staff_communications_private.station_pending p
  JOIN session_employee e ON e.id = p.actor;
$$;

CREATE FUNCTION public.staff_message_station_message(actor uuid, session_token text, message uuid, acknowledge boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  employee uuid := public.staff_message_station_session(actor, session_token);
  receipt jsonb;
BEGIN
  IF employee IS NULL THEN RETURN jsonb_build_object('locked', true); END IF;
  SELECT to_jsonb(i) INTO receipt FROM public.staff_communication_inbox(employee, false, message, 0) i;
  IF receipt IS NULL THEN RETURN jsonb_build_object('error', 'Message unavailable.'); END IF;
  IF acknowledge AND (receipt->>'requires_acknowledgment')::boolean IS NOT TRUE THEN
    RETURN jsonb_build_object('error', 'This message does not require acknowledgment.');
  END IF;
  PERFORM public.update_staff_communication_receipt(employee, message,
    CASE WHEN acknowledge THEN 'acknowledge' ELSE 'open' END);
  SELECT to_jsonb(i) INTO receipt FROM public.staff_communication_inbox(employee, false, message, 0) i;
  IF receipt IS NULL THEN RETURN jsonb_build_object('locked', true); END IF;
  RETURN jsonb_build_object('message', receipt, 'messages', public.staff_message_station_pending(actor, session_token));
END;
$$;

CREATE FUNCTION public.staff_message_station_announcement(actor uuid, title text DEFAULT NULL,
  body text DEFAULT NULL, display_days integer DEFAULT NULL, retire_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  PERFORM staff_communications_private.require_message_owner(actor);
  IF retire_id IS NOT NULL THEN
    UPDATE staff_communications_private.station_announcements SET retired_at = now()
    WHERE id = retire_id AND retired_at IS NULL;
  ELSIF title IS NOT NULL AND body IS NOT NULL THEN
    IF display_days IS NOT NULL AND display_days NOT IN (1, 7) THEN
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid display duration';
    END IF;
    INSERT INTO staff_communications_private.station_announcements (author_id, title, body, expires_at)
    VALUES (actor, btrim(title), btrim(body), now() + make_interval(days => display_days));
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.posted_at DESC, a.id), '[]'::jsonb)
    FROM staff_communications_private.station_active_announcements a);
END;
$$;

REVOKE ALL ON FUNCTION public.staff_message_station_home(uuid), public.staff_message_station_pin(uuid,text),
  public.staff_message_station_unlock(uuid,uuid,text), public.staff_message_station_session(uuid,text,boolean),
  public.staff_message_station_pending(uuid,text), public.staff_message_station_message(uuid,text,uuid,boolean),
  public.staff_message_station_announcement(uuid,text,text,integer,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.staff_message_station_home(uuid), public.staff_message_station_pin(uuid,text),
  public.staff_message_station_unlock(uuid,uuid,text), public.staff_message_station_session(uuid,text,boolean),
  public.staff_message_station_pending(uuid,text), public.staff_message_station_message(uuid,text,uuid,boolean),
  public.staff_message_station_announcement(uuid,text,text,integer,uuid)
  TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
