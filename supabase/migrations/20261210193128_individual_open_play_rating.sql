-- Both workspaces share score entry, completion and correction rules.
-- Require each edit to match the existing RPC so a schema drift aborts the migration.
CREATE FUNCTION pg_temp.change_rating_rule(definition text, old_rule text, new_rule text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  IF strpos(definition, old_rule) = 0 THEN
    RAISE EXCEPTION 'Expected Club Rating rule was not found: %', old_rule;
  END IF;
  RETURN replace(definition, old_rule, new_rule);
END;
$$;

DO $migration$
DECLARE
  club_schema text;
  rpc_name text;
  definition text;
BEGIN
  FOREACH club_schema IN ARRAY ARRAY['public', 'pbk_poulsbo_rating'] LOOP
    EXECUTE format(
      'ALTER TABLE %1$I.club_rating_sessions ADD COLUMN players_per_game smallint NOT NULL DEFAULT 4 CHECK (players_per_game IN (1, 4))',
      club_schema
    );

    EXECUTE format($definition$
      CREATE FUNCTION %1$I.limit_individual_rating_roster()
      RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $function$
      DECLARE
        expected_players smallint;
      BEGIN
        SELECT players_per_game INTO expected_players
        FROM %1$I.club_rating_sessions WHERE id = NEW.session_id FOR UPDATE;

        IF expected_players = 1 AND EXISTS (
          SELECT 1 FROM %1$I.club_rating_session_players
          WHERE session_id = NEW.session_id AND club_rating_player_id <> NEW.club_rating_player_id
        ) THEN
          RAISE SQLSTATE 'PT409' USING MESSAGE = 'This open-play session already has its rated player.';
        END IF;
        RETURN NEW;
      END;
      $function$;
    $definition$, club_schema);
    EXECUTE format(
      'CREATE TRIGGER limit_individual_rating_roster BEFORE INSERT OR UPDATE OF session_id, club_rating_player_id
       ON %1$I.club_rating_session_players FOR EACH ROW EXECUTE FUNCTION %1$I.limit_individual_rating_roster()',
      club_schema
    );
    EXECUTE format('REVOKE ALL ON FUNCTION %I.limit_individual_rating_roster() FROM PUBLIC, anon, authenticated', club_schema);

    definition := pg_get_functiondef(format('%I.save_club_rating_video(uuid,uuid,jsonb)', club_schema)::regprocedure);
    definition := pg_temp.change_rating_rule(definition, 'jsonb_array_length(p_scores) <> 4', 'jsonb_array_length(p_scores) NOT IN (1, 4)');
    definition := pg_temp.change_rating_rule(definition, 'Exactly four player scores are required.', 'One or four player scores are required.');
    definition := pg_temp.change_rating_rule(definition, 'v_count <> 4', 'v_count <> v_session.players_per_game');
    definition := pg_temp.change_rating_rule(definition, 'v_unique_count <> 4', 'v_unique_count <> v_session.players_per_game');
    definition := pg_temp.change_rating_rule(definition, 'v_valid_count <> 4', 'v_valid_count <> v_session.players_per_game');
    definition := pg_temp.change_rating_rule(definition, 'Four different players with valid ratings between 0 and 8 are required.', 'The number of player ratings must match the session type, with a valid rating between 0 and 8 for each player.');
    definition := pg_temp.change_rating_rule(definition, 'All four players must be marked attended in this session.', 'Every rated player must be marked attended in this session.');
    definition := pg_temp.change_rating_rule(definition, '''scoresSaved'', 4', '''scoresSaved'', v_session.players_per_game');
    EXECUTE definition;

    definition := pg_get_functiondef(format('%I.complete_club_rating_session(uuid)', club_schema)::regprocedure);
    definition := pg_temp.change_rating_rule(definition, 'COUNT(*) <> 4', 'COUNT(*) <> v_session.players_per_game');
    definition := pg_temp.change_rating_rule(definition, 'COUNT(DISTINCT club_rating_player_id) <> 4', 'COUNT(DISTINCT club_rating_player_id) <> v_session.players_per_game');
    definition := pg_temp.change_rating_rule(definition, 'Every game must contain four distinct players and one recording', 'Every game must contain the required number of distinct rated players and one recording');
    EXECUTE definition;

    FOREACH rpc_name IN ARRAY ARRAY['correct_club_rating_video_open', 'correct_club_rating_video_completed'] LOOP
      definition := pg_get_functiondef(format('%I.%I(uuid,uuid,jsonb,text,uuid)', club_schema, rpc_name)::regprocedure);
      definition := pg_temp.change_rating_rule(definition, 'jsonb_array_length(p_scores) <> 4', 'jsonb_array_length(p_scores) NOT IN (1, 4)');
      definition := pg_temp.change_rating_rule(definition, 'Exactly four player ratings are required', 'One or four player ratings are required');
      definition := pg_temp.change_rating_rule(definition, ') <> 4 THEN', ') <> v_session.players_per_game THEN');
      definition := pg_temp.change_rating_rule(definition, 'Video must contain exactly four scores', 'Recorded score count does not match the session type');
      definition := pg_temp.change_rating_rule(definition, 'Each player must appear exactly once', 'Each rated player must appear exactly once');
      EXECUTE definition;
    END LOOP;

    definition := pg_get_functiondef(format('%I.add_completed_club_rating_game(uuid,uuid,jsonb,uuid)', club_schema)::regprocedure);
    definition := pg_temp.change_rating_rule(definition, 'session_status text;', 'session_status text; expected_players smallint;');
    definition := pg_temp.change_rating_rule(definition, 'SELECT status, session_date INTO session_status, played_on', 'SELECT status, session_date, players_per_game INTO session_status, played_on, expected_players');
    definition := pg_temp.change_rating_rule(definition, 'HAVING count(*) = 4', 'HAVING count(*) = expected_players');
    EXECUTE definition;
  END LOOP;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
