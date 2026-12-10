-- Use the same transaction and permission model in both club workspaces.
DO $migration$
DECLARE
  club_schema text;
BEGIN
  FOREACH club_schema IN ARRAY ARRAY['public', 'pbk_poulsbo_rating'] LOOP
    EXECUTE format($definition$
      CREATE FUNCTION %1$I.add_club_rating_session_player(
        p_session_id uuid,
        p_player_id uuid DEFAULT NULL,
        p_name text DEFAULT NULL,
        p_email text DEFAULT NULL
      )
      RETURNS text
      LANGUAGE plpgsql
      SET search_path = ''
      AS $function$
      DECLARE
        session_status text;
        player_id uuid := p_player_id;
        player_name text;
        email_address text := lower(btrim(p_email));
      BEGIN
        SELECT status INTO session_status
        FROM %1$I.club_rating_sessions
        WHERE id = p_session_id
        FOR UPDATE;

        IF NOT FOUND THEN
          RAISE SQLSTATE 'PT404' USING MESSAGE = 'Session not found.';
        END IF;
        IF session_status NOT IN ('scheduled', 'in_progress') THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'This session can no longer accept players.';
        END IF;

        IF player_id IS NULL THEN
          IF nullif(btrim(p_name), '') IS NULL OR length(btrim(p_name)) > 200
            OR email_address IS NULL OR length(email_address) > 320
            OR email_address !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN
            RAISE invalid_parameter_value USING MESSAGE = 'Enter a player name and a valid email address.';
          END IF;

          SELECT id INTO player_id
          FROM %1$I.club_rating_players
          WHERE lower(btrim(email)) = email_address;

          IF NOT FOUND THEN
            player_id := gen_random_uuid();
            INSERT INTO %1$I.club_rating_players (
              id, pbk_player_id, full_name, email, games_needed, rating_status
            ) VALUES (
              player_id, 'PBK-' || player_id::text, btrim(p_name), email_address, 12, 'provisional'
            )
            ON CONFLICT DO NOTHING
            RETURNING id INTO player_id;

            IF player_id IS NULL THEN
              SELECT id INTO player_id
              FROM %1$I.club_rating_players
              WHERE lower(btrim(email)) = email_address;
            END IF;
          END IF;
        END IF;

        SELECT full_name INTO player_name
        FROM %1$I.club_rating_players
        WHERE id = player_id;
        IF NOT FOUND THEN
          RAISE SQLSTATE 'PT404' USING MESSAGE = 'Player not found in this club.';
        END IF;

        INSERT INTO %1$I.club_rating_session_players AS roster (
          session_id, club_rating_player_id, attendance_status
        ) VALUES (
          p_session_id, player_id, 'attended'
        )
        ON CONFLICT (session_id, club_rating_player_id) DO UPDATE
        SET attendance_status = EXCLUDED.attendance_status
        WHERE roster.attendance_status IS DISTINCT FROM EXCLUDED.attendance_status;

        RETURN player_name;
      END;
      $function$;
    $definition$, club_schema);

    EXECUTE format('REVOKE ALL ON FUNCTION %I.add_club_rating_session_player(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated, service_role', club_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.add_club_rating_session_player(uuid, uuid, text, text) TO service_role', club_schema);
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
