import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const uuid = (n: number) => `60000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const rated = uuid(1);
const other = uuid(2);
const staff = uuid(3);
const first = uuid(10);
const second = uuid(11);
const renewal = uuid(12);
const group = uuid(13);
const scores = (rating: number) => JSON.stringify([{ playerId: rated, rating }]);

async function migration(filename: string) {
  return readFile(new URL(`../supabase/migrations/${filename}`, import.meta.url), "utf8");
}

test("individual open play records, corrects, and completes games for one rated player", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE TABLE public.staff_users (user_id uuid PRIMARY KEY);
    INSERT INTO public.staff_users VALUES ('${staff}');
    GRANT SELECT ON public.staff_users TO service_role;
  `);
  // The Poulsbo baseline includes every underlying Club Rating table and RPC.
  const baseline = await migration("20261208234820_poulsbo_club_rating.sql");
  await db.exec(baseline);
  await db.exec(baseline.replace("CREATE SCHEMA pbk_poulsbo_rating;", "").replaceAll("pbk_poulsbo_rating", "public"));
  for (const file of [
    "20261210185843_manual_club_rating_roster.sql",
    "20261210191918_add_missed_club_rating_game.sql",
    "20261210193128_individual_open_play_rating.sql",
  ]) {
    await db.exec(await migration(file));
  }

  for (const schema of ["public", "pbk_poulsbo_rating"]) {
    await db.exec(`
      INSERT INTO ${schema}.club_rating_players (id, pbk_player_id, full_name) VALUES
        ('${rated}', 'RATED', 'Rated player'), ('${other}', 'OTHER', 'Other player');
      INSERT INTO ${schema}.club_rating_sessions (id, session_name, session_date, players_per_game) VALUES
        ('${first}', 'Open play 1', '2026-11-19', 1),
        ('${second}', 'Open play 2', '2026-12-06', 1),
        ('${renewal}', 'Open play 3', '2027-03-06', 1);
      INSERT INTO ${schema}.club_rating_sessions (id, session_name, session_date)
        VALUES ('${group}', 'Ladder', '2026-12-08');
    `);
    await db.exec("SET ROLE service_role");
    const add = (sessionId: string, playerId = rated) =>
      db.query(`SELECT ${schema}.add_club_rating_session_player($1, $2)`, [sessionId, playerId]);
    const save = (sessionId: string, videoId: string, value = 3.6) =>
      db.query<{ saved: { scoresSaved: number } }>(
        `SELECT ${schema}.save_club_rating_video($1, $2, $3) AS saved`, [sessionId, videoId, scores(value)],
      );
    const complete = (id: string) => db.query(`SELECT ${schema}.complete_club_rating_session($1)`, [id]);
    const late = (sessionId: string, videoId: string, value = 3.6) => db.query<{ result: Record<string, unknown> }>(
      `SELECT ${schema}.add_completed_club_rating_game($1, $2, $3, $4) AS result`,
      [sessionId, videoId, scores(value), staff],
    );

    for (const sessionId of [first, second, renewal, group]) await add(sessionId);
    await add(first);
    await assert.rejects(add(first, other), /already has its rated player/);
    await assert.rejects(save(group, uuid(29)), /number of player ratings must match/);
    await assert.rejects(db.query(
      `SELECT ${schema}.save_club_rating_video($1, $2, $3)`,
      [first, uuid(29), JSON.stringify([{ playerId: other, rating: 3.6 }])],
    ), /must be marked attended/);

    for (let n = 30; n < 35; n++) {
      assert.equal((await save(first, uuid(n))).rows[0].saved.scoresSaved, 1);
    }
    await db.query(
      `SELECT ${schema}.correct_club_rating_video_open($1, $2, $3, $4, $5)`,
      [first, uuid(30), scores(3.7), "Correct single-player score", staff],
    );
    await complete(first);

    for (let n = 40; n < 46; n++) await save(second, uuid(n));
    await complete(second);
    await db.query(
      `SELECT ${schema}.correct_club_rating_video_completed($1, $2, $3, $4, $5)`,
      [second, uuid(40), scores(3.7), "Correct single-player score", staff],
    );
    assert.equal((await late(first, uuid(35))).rows[0].result.ratingsPublished, 1);
    assert.equal((await late(first, uuid(35))).rows[0].result.alreadySaved, true);
    assert.deepEqual((await db.query(`
      SELECT rating_status, qualification_date::text, period_deadline::text
      FROM ${schema}.club_rating_players WHERE id = $1
    `, [rated])).rows, [{ rating_status: "qualified", qualification_date: "2026-12-06", period_deadline: "2027-03-06" }]);

    for (let n = 50; n < 56; n++) await save(renewal, uuid(n), 3.8);
    await complete(renewal);
    assert.deepEqual((await db.query(`
      SELECT period_deadline::text, total_games FROM ${schema}.club_rating_players WHERE id = $1
    `, [rated])).rows, [{ period_deadline: "2027-06-06", total_games: 18 }]);
    assert.deepEqual((await db.query(`
      SELECT count(*)::integer AS games FROM ${schema}.club_rating_games WHERE club_rating_player_id = $1
    `, [other])).rows, [{ games: 0 }]);

    const groupPlayers = [rated, other, uuid(4), uuid(5)];
    for (const playerId of groupPlayers.slice(2)) {
      await db.query(`
        INSERT INTO ${schema}.club_rating_players (id, pbk_player_id, full_name)
        VALUES ($1, $2, 'Group player')
      `, [playerId, playerId]);
    }
    for (const playerId of groupPlayers.slice(1)) await add(group, playerId);
    assert.deepEqual((await db.query<{ saved: { scoresSaved: number } }>(
      `SELECT ${schema}.save_club_rating_video($1, $2, $3) AS saved`,
      [group, uuid(60), JSON.stringify(groupPlayers.map((playerId) => ({ playerId, rating: 3.7 })))],
    )).rows[0].saved.scoresSaved, 4);
    await complete(group);
    await db.exec("RESET ROLE");
  }
});
