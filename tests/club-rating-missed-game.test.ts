import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const schema = "pbk_poulsbo_rating";
const id = (suffix: number) => `10000000-0000-4000-8000-${String(suffix).padStart(12, "0")}`;
const players = [id(1), id(2), id(3), id(4)];
const earlierSession = id(10);
const laterSession = id(11);
const video = id(20);
const operator = id(21);

test("a late sixth game qualifies or renews the affected players using session dates", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;");
  for (const migration of [
    "20261208234820_poulsbo_club_rating.sql",
    "20261210191918_add_missed_club_rating_game.sql",
  ]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  await db.exec(`
    INSERT INTO ${schema}.club_rating_sessions (id, session_name, session_date, status) VALUES
      ('${earlierSession}', 'Test ladder', '2026-11-19', 'in_progress'),
      ('${laterSession}', 'Later test ladder', '2026-12-06', 'in_progress');
    INSERT INTO ${schema}.club_rating_players
      (id, pbk_player_id, full_name, rating_status, club_rating, qualification_date, period_start, period_deadline)
    VALUES
      ('${players[0]}', 'A', 'Provisional', 'provisional', NULL, NULL, NULL, NULL),
      ('${players[1]}', 'B', 'Eligible for renewal', 'qualified', 3.8, '2026-08-19', '2026-08-19', '2026-11-19'),
      ('${players[2]}', 'C', 'Renewed later', 'qualified', 4, '2026-08-19', '2026-12-06', '2027-03-06'),
      ('${players[3]}', 'D', 'One session', 'provisional', NULL, NULL, NULL, NULL);
    INSERT INTO ${schema}.club_rating_session_players (session_id, club_rating_player_id, attendance_status)
    SELECT '${earlierSession}', id, 'attended' FROM ${schema}.club_rating_players;
    INSERT INTO ${schema}.club_rating_session_players (session_id, club_rating_player_id, attendance_status)
    VALUES ('${laterSession}', '${players[0]}', 'attended');
    INSERT INTO ${schema}.club_rating_games
      (session_id, session_date, game_number, video_id, club_rating_player_id, rating_after, game_data)
    SELECT '${earlierSession}', '2026-11-19', n, gen_random_uuid(), id, 3.5, '{"source":"pb_vision"}'
    FROM generate_series(1, 5) n CROSS JOIN ${schema}.club_rating_players;
    INSERT INTO ${schema}.club_rating_games
      (session_id, session_date, game_number, video_id, club_rating_player_id, rating_after, game_data)
    SELECT '${laterSession}', '2026-12-06', n, gen_random_uuid(), '${players[0]}', 3.8, '{"source":"pb_vision"}'
    FROM generate_series(1, 6) n;
    UPDATE ${schema}.club_rating_sessions SET status = 'completed';
    SELECT ${schema}.save_club_rating_session_history('${earlierSession}', id, club_rating, club_rating, 'none')
    FROM ${schema}.club_rating_players;
    SELECT ${schema}.save_club_rating_session_history('${laterSession}', '${players[0]}', NULL, NULL, 'none');
    GRANT USAGE ON SCHEMA ${schema} TO authenticated;
  `);

  const scores = JSON.stringify(players.map((playerId) => ({ playerId, rating: 3.5 })));
  const append = (videoId = video, input = scores) =>
    db.query<{ result: Record<string, unknown> }>(
      `SELECT ${schema}.add_completed_club_rating_game($1, $2, $3, $4) AS result`,
      [earlierSession, videoId, input, operator],
    );

  await db.exec("SET ROLE authenticated");
  await assert.rejects(append(), /permission denied for function/);
  await db.exec("SET ROLE service_role");
  await assert.rejects(db.query(`SELECT ${schema}.save_club_rating_video($1, $2, $3)`,
    [earlierSession, video, scores]), /not accepting scores/);
  await assert.rejects(append(video, scores.replace(players[3], id(99))), /must be marked attended/);

  assert.deepEqual((await append()).rows[0].result, {
    success: true, gameNumber: 6, videoId: video, scoresSaved: 4, ratingsPublished: 1, renewalsUpdated: 1,
  });
  assert.deepEqual((await append()).rows[0].result, { gameNumber: 6, videoId: video, alreadySaved: true });
  await assert.rejects(append(video, scores.replace("3.5", "4.5")), /already been recorded/);

  const result = await db.query(`
    SELECT pbk_player_id AS player, rating_status AS status, club_rating AS rating,
      qualification_date::text AS qualified, period_deadline::text AS deadline, total_games AS games
    FROM ${schema}.club_rating_players ORDER BY pbk_player_id
  `);
  assert.deepEqual(result.rows, [
    { player: "A", status: "qualified", rating: "3.650", qualified: "2026-12-06", deadline: "2027-03-06", games: 12 },
    { player: "B", status: "qualified", rating: "3.800", qualified: "2026-08-19", deadline: "2027-02-19", games: 6 },
    { player: "C", status: "qualified", rating: "4.000", qualified: "2026-08-19", deadline: "2027-03-06", games: 6 },
    { player: "D", status: "provisional", rating: null, qualified: null, deadline: null, games: 6 },
  ]);
  assert.deepEqual((await db.query(`
    SELECT count(*)::integer AS scores
    FROM ${schema}.club_rating_games g JOIN ${schema}.club_rating_sessions s ON s.id = g.session_id
    WHERE g.video_id = $1 AND g.game_number = 6 AND s.status = 'completed' AND g.session_date = s.session_date
      AND g.game_data->>'missed_game_entered_by' = $2
  `, [video, operator])).rows, [{ scores: 4 }]);
  assert.deepEqual((await db.query(`
    SELECT count(*)::integer AS snapshots FROM ${schema}.club_rating_session_history
    WHERE session_id = $1 AND game_count = 6 AND qualifying_session
  `, [earlierSession])).rows, [{ snapshots: 4 }]);
  assert.deepEqual((await db.query(`
    SELECT rating_action FROM ${schema}.club_rating_session_history WHERE session_id = $1
  `, [laterSession])).rows, [{ rating_action: "initial_qualification" }]);
});
