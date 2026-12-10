-- Save a missed PB Vision game and reconcile only the four players who played it.
DO $migration$
DECLARE
  club_schema text;
BEGIN
  FOREACH club_schema IN ARRAY ARRAY['public', 'pbk_poulsbo_rating'] LOOP
    EXECUTE format($definition$
      CREATE FUNCTION %1$I.add_completed_club_rating_game(
        p_session_id uuid,
        p_video_id uuid,
        p_scores jsonb,
        p_staff_user_id uuid
      )
      RETURNS jsonb
      LANGUAGE plpgsql
      SET search_path = ''
      AS $function$
      DECLARE
        session_status text;
        played_on date;
        saved_game jsonb;
        player_before record;
        rolling record;
        snapshot record;
        previous_game_count integer;
        new_deadline date;
        published_action text;
        published_count integer := 0;
        renewed_count integer := 0;
      BEGIN
        IF p_staff_user_id IS NULL OR p_video_id IS NULL THEN
          RAISE invalid_parameter_value USING MESSAGE = 'Staff and video IDs are required.';
        END IF;

        SELECT status, session_date INTO session_status, played_on
        FROM %1$I.club_rating_sessions WHERE id = p_session_id FOR UPDATE;
        IF NOT FOUND THEN
          RAISE SQLSTATE 'PT404' USING MESSAGE = 'Session not found.';
        END IF;
        IF session_status <> 'completed' THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'A missed game must be added to a completed session.';
        END IF;

        -- Serialize retries and conflicting uses of this video ID.
        PERFORM pg_advisory_xact_lock(hashtextextended('%1$I:club-rating-video:' || p_video_id::text, 0));
        IF EXISTS (SELECT 1 FROM %1$I.club_rating_games WHERE video_id = p_video_id) THEN
          SELECT jsonb_build_object('gameNumber', min(game_number), 'videoId', p_video_id,
            'alreadySaved', true)
          INTO saved_game
          FROM %1$I.club_rating_games
          WHERE video_id = p_video_id
          HAVING count(*) = 4 AND bool_and(session_id = p_session_id)
            AND bool_and(game_data->>'missed_game_entered_by' IS NOT NULL)
            AND jsonb_agg(jsonb_build_object('playerId', club_rating_player_id, 'rating', rating_after)
                ORDER BY club_rating_player_id) = (
              SELECT jsonb_agg(jsonb_build_object('playerId', (score->>'playerId')::uuid,
                  'rating', round((score->>'rating')::numeric, 3))
                ORDER BY (score->>'playerId')::uuid)
              FROM jsonb_array_elements(p_scores) AS score
            );
          IF FOUND THEN RETURN saved_game; END IF;
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'This video has already been recorded.';
        END IF;

        -- Reuse normal score validation and numbering. The session row is locked and
        -- these intermediate states are visible only inside this transaction.
        UPDATE %1$I.club_rating_sessions SET status = 'in_progress' WHERE id = p_session_id;
        saved_game := %1$I.save_club_rating_video(p_session_id, p_video_id, p_scores);
        UPDATE %1$I.club_rating_games
        SET game_data = game_data || jsonb_build_object(
          'missed_game_entered_by', p_staff_user_id, 'missed_game_entered_at', transaction_timestamp())
        WHERE session_id = p_session_id AND video_id = p_video_id;
        UPDATE %1$I.club_rating_sessions SET status = 'completed', updated_at = now() WHERE id = p_session_id;

        -- Match the lock order of normal completion and score correction.
        FOR player_before IN
          SELECT p.* FROM %1$I.club_rating_players p
          JOIN %1$I.club_rating_games g ON g.club_rating_player_id = p.id
          WHERE g.session_id = p_session_id AND g.video_id = p_video_id
          ORDER BY p.id FOR UPDATE OF p
        LOOP
          published_action := 'none';
          SELECT count(*)::integer INTO previous_game_count
          FROM %1$I.club_rating_games
          WHERE session_id = p_session_id AND club_rating_player_id = player_before.id
            AND video_id <> p_video_id AND game_number > 0
            AND game_data->>'source' = 'pb_vision' AND rating_after BETWEEN 0 AND 8;

          -- The sixth game can unlock a first rating or restore a rating after a reset.
          IF previous_game_count = 5 AND (
            player_before.rating_status = 'provisional' OR (
              player_before.rating_status = 'requalification_required'
              AND played_on > player_before.requalification_started_at::date
            )
          ) THEN
            SELECT * INTO rolling FROM %1$I.calculate_club_rating_rolling(player_before.id);
            IF rolling.qualifying_sessions = 2 AND rolling.rolling_rating IS NOT NULL THEN
              published_action := CASE player_before.rating_status WHEN 'provisional' THEN 'initial_qualification'
                ELSE 'requalification' END;
              new_deadline := (rolling.latest_session_date + interval '3 months')::date;

              UPDATE %1$I.club_rating_players
              SET club_rating = rolling.rolling_rating, rating_status = 'qualified',
                qualification_date = COALESCE(qualification_date, rolling.latest_session_date),
                period_start = rolling.latest_session_date, period_deadline = new_deadline, updated_at = now()
              WHERE id = player_before.id;

              INSERT INTO %1$I.club_rating_history (
                club_rating_player_id, source_record_id, rating_date, previous_rating, new_rating,
                rating_change, reason, notes, source_data
              ) VALUES (
                player_before.id, 'missed-game:' || p_video_id::text, rolling.latest_session_date,
                player_before.club_rating, rolling.rolling_rating, rolling.rolling_rating - player_before.club_rating,
                published_action, 'Published after a missed PB Vision game was added to its original session',
                jsonb_build_object('session_id', p_session_id, 'video_id', p_video_id, 'entered_by', p_staff_user_id,
                  'qualifying_sessions', rolling.qualifying_sessions, 'selected_games', 12)
              );
              PERFORM %1$I.refresh_pending_club_rating_deadline(player_before.id, new_deadline);
              published_count := published_count + 1;
            END IF;
          ELSIF player_before.rating_status = 'qualified' THEN
            IF %1$I.advance_club_rating_renewal(player_before.id, p_session_id) THEN
              renewed_count := renewed_count + 1;
            END IF;
          END IF;

          PERFORM %1$I.sync_club_rating_counters(player_before.id);
          WITH ranked AS (
            SELECT id, game_number, video_id, rating_after,
              row_number() OVER (ORDER BY rating_after DESC, id) AS score_rank
            FROM %1$I.club_rating_games
            WHERE session_id = p_session_id AND club_rating_player_id = player_before.id
              AND video_id IS NOT NULL AND game_data->>'source' = 'pb_vision' AND rating_after BETWEEN 0 AND 8
          ), scores AS (
            SELECT *, jsonb_build_object('game_id', id, 'game_number', game_number,
              'video_id', video_id, 'rating', rating_after) AS game
            FROM ranked
          )
          SELECT count(*)::integer AS game_count,
            jsonb_agg(game ORDER BY game_number NULLS LAST, id) AS individual_games,
            CASE WHEN count(*) >= 6 THEN jsonb_agg(game ORDER BY score_rank) FILTER (WHERE score_rank <= 6)
              ELSE '[]'::jsonb END AS selected_games,
            CASE WHEN count(*) >= 6 THEN round(avg(rating_after) FILTER (WHERE score_rank <= 6), 3)
              END AS session_average
          INTO snapshot FROM scores;

          UPDATE %1$I.club_rating_session_history
          SET game_count = snapshot.game_count, individual_game_ratings = snapshot.individual_games,
            selected_game_ratings = snapshot.selected_games, qualifying_session = snapshot.game_count >= 6,
            session_average = snapshot.session_average
          WHERE session_id = p_session_id AND club_rating_player_id = player_before.id;
          IF NOT FOUND THEN
            PERFORM %1$I.save_club_rating_session_history(
              p_session_id, player_before.id, NULL, NULL, 'none');
          END IF;

          IF published_action <> 'none' THEN
            -- Place the publication at the qualifying date, which can be a later session.
            UPDATE %1$I.club_rating_session_history h
            SET rating_action = published_action,
              official_rating_after = rolling.rolling_rating
            WHERE h.club_rating_player_id = player_before.id
              AND h.session_id = (
                SELECT eligible.session_id
                FROM %1$I.eligible_club_rating_renewal_dates(player_before.id) eligible
                JOIN %1$I.club_rating_sessions s ON s.id = eligible.session_id
                WHERE eligible.session_date = rolling.latest_session_date
                ORDER BY s.created_at DESC, s.id DESC LIMIT 1
              )
              AND h.rating_action = 'none';
          END IF;
        END LOOP;

        RETURN saved_game || jsonb_build_object('ratingsPublished', published_count, 'renewalsUpdated', renewed_count);
      END;
      $function$;
    $definition$, club_schema);
    EXECUTE format('REVOKE ALL ON FUNCTION %I.add_completed_club_rating_game(uuid, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated', club_schema);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %I.add_completed_club_rating_game(uuid, uuid, jsonb, uuid) TO service_role', club_schema);
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
