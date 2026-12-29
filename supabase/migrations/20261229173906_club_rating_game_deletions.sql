-- Keep an audit copy of every removed PB Vision game. Only open sessions
-- can be changed here; completed sessions retain their existing protections.
BEGIN;
DO $migration$
DECLARE
  club_schema text;
BEGIN
  FOREACH club_schema IN ARRAY ARRAY['public', 'pbk_poulsbo_rating'] LOOP
    EXECUTE format($table$
      CREATE TABLE %1$I.club_rating_game_deletions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        session_id uuid NOT NULL,
        video_id uuid NOT NULL,
        game_number integer NOT NULL,
        original_games jsonb NOT NULL CHECK (jsonb_typeof(original_games) = 'array'),
        deletion_reason text NOT NULL CHECK (char_length(btrim(deletion_reason)) BETWEEN 10 AND 500),
        deleted_by uuid NOT NULL,
        deleted_at timestamptz NOT NULL DEFAULT now()
      )
    $table$, club_schema);
    EXECUTE format('ALTER TABLE %I.club_rating_game_deletions ENABLE ROW LEVEL SECURITY', club_schema);
    EXECUTE format('REVOKE ALL ON %I.club_rating_game_deletions FROM PUBLIC, anon, authenticated, service_role', club_schema);
    EXECUTE format('GRANT SELECT, INSERT ON %I.club_rating_game_deletions TO service_role', club_schema);

    EXECUTE format($definition$
      CREATE FUNCTION %1$I.delete_open_club_rating_game(
        p_session_id uuid, p_video_id uuid, p_reason text, p_staff_user_id uuid
      )
      RETURNS jsonb
      LANGUAGE plpgsql
      SECURITY INVOKER
      SET search_path = ''
      AS $function$
      DECLARE
        v_session record;
        v_count integer;
        v_distinct_players integer;
        v_distinct_games integer;
        v_valid boolean;
        v_number integer;
        v_original jsonb;
      BEGIN
        IF p_staff_user_id IS NULL OR p_session_id IS NULL OR p_video_id IS NULL
          OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 10 AND 500 THEN
          RAISE SQLSTATE 'PT400' USING MESSAGE = 'A valid game and deletion reason of 10 to 500 characters are required.';
        END IF;
        SELECT status, players_per_game INTO v_session
          FROM %1$I.club_rating_sessions WHERE id = p_session_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE SQLSTATE 'PT404' USING MESSAGE = 'Rating session not found.';
        END IF;
        IF v_session.status NOT IN ('scheduled', 'in_progress') THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'Only open rating sessions support game removal.';
        END IF;
        SELECT count(*), count(DISTINCT g.club_rating_player_id), count(DISTINCT g.game_number),
          bool_and(coalesce(g.game_data->>'source' = 'pb_vision' AND g.rating_after IS NOT NULL AND g.game_number > 0, false)),
          min(g.game_number), jsonb_agg(to_jsonb(g) ORDER BY g.id)
        INTO v_count, v_distinct_players, v_distinct_games, v_valid, v_number, v_original
        FROM %1$I.club_rating_games g
        WHERE g.session_id = p_session_id AND g.video_id = p_video_id;
        IF v_count = 0 THEN
          RAISE SQLSTATE 'PT404' USING MESSAGE = 'Game not found. Refresh the recorded games.';
        END IF;
        IF v_count <> v_session.players_per_game OR v_distinct_players <> v_count
          OR v_distinct_games <> 1 OR v_valid IS DISTINCT FROM true THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'This game has inconsistent records and needs management review.';
        END IF;
        INSERT INTO %1$I.club_rating_game_deletions
          (session_id, video_id, game_number, original_games, deletion_reason, deleted_by)
        VALUES (p_session_id, p_video_id, v_number, v_original, btrim(p_reason), p_staff_user_id);
        DELETE FROM %1$I.club_rating_games
         WHERE session_id = p_session_id AND video_id = p_video_id;
        RETURN jsonb_build_object('success', true, 'gameNumber', v_number, 'scoresRemoved', v_count);
      END;
      $function$;
    $definition$, club_schema);
    EXECUTE format('REVOKE ALL ON FUNCTION %I.delete_open_club_rating_game(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated', club_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.delete_open_club_rating_game(uuid, uuid, text, uuid) TO service_role', club_schema);
  END LOOP;
END;
$migration$;
NOTIFY pgrst, 'reload schema';
COMMIT;
