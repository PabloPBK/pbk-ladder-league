import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const session = "10000000-0000-4000-8000-000000000001";
const player = "10000000-0000-4000-8000-000000000002";

test("manual Club Rating roster additions are isolated, idempotent, and protected by the session lock", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec("CREATE SCHEMA pbk_poulsbo_rating; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  for (const schema of ["public", "pbk_poulsbo_rating"]) {
    await db.exec(`
      CREATE TABLE ${schema}.club_rating_sessions(id uuid PRIMARY KEY, status text NOT NULL);
      CREATE TABLE ${schema}.club_rating_players(
        id uuid PRIMARY KEY, pbk_player_id text NOT NULL UNIQUE, full_name text NOT NULL, email text,
        games_needed integer NOT NULL DEFAULT 12, rating_status text NOT NULL DEFAULT 'provisional'
      );
      CREATE UNIQUE INDEX ON ${schema}.club_rating_players(lower(btrim(email))) WHERE email IS NOT NULL AND btrim(email) <> '';
      CREATE TABLE ${schema}.club_rating_session_players(
        session_id uuid REFERENCES ${schema}.club_rating_sessions, club_rating_player_id uuid REFERENCES ${schema}.club_rating_players,
        attendance_status text NOT NULL, rating_override_reason text, UNIQUE(session_id, club_rating_player_id)
      );
      INSERT INTO ${schema}.club_rating_sessions VALUES ('${session}', 'scheduled');
      GRANT USAGE ON SCHEMA ${schema} TO authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA ${schema} TO service_role;
    `);
  }
  await db.exec(await readFile(new URL("../supabase/migrations/20261210185843_manual_club_rating_roster.sql", import.meta.url), "utf8"));
  await db.query("INSERT INTO public.club_rating_players(id,pbk_player_id,full_name) VALUES ($1,'EXISTING','Existing player')", [player]);
  await db.query("INSERT INTO public.club_rating_session_players VALUES ($1,$2,'registered','Preserve staff note')", [session, player]);
  await db.exec("SET ROLE authenticated");
  await assert.rejects(db.query("SELECT public.add_club_rating_session_player($1,$2)", [session, player]), /permission denied/);
  await db.exec("SET ROLE service_role");

  for (let i = 0; i < 2; i++) {
    await db.query("SELECT public.add_club_rating_session_player($1,$2)", [session, player]);
    await db.query("SELECT pbk_poulsbo_rating.add_club_rating_session_player($1,NULL,'New player','PLAYER@example.com')", [session]);
  }
  await assert.rejects(db.query("SELECT pbk_poulsbo_rating.add_club_rating_session_player($1,$2)", [session, player]), /not found in this club/);
  assert.deepEqual((await db.query("SELECT attendance_status,rating_override_reason FROM public.club_rating_session_players")).rows,
    [{ attendance_status: "attended", rating_override_reason: "Preserve staff note" }]);
  assert.deepEqual((await db.query(`SELECT p.email,p.games_needed,p.rating_status,r.attendance_status
    FROM pbk_poulsbo_rating.club_rating_players p JOIN pbk_poulsbo_rating.club_rating_session_players r
    ON r.club_rating_player_id=p.id`)).rows,
    [{ email: "player@example.com", games_needed: 12, rating_status: "provisional", attendance_status: "attended" }]);
  assert.equal((await db.query("SELECT id FROM public.club_rating_players")).rows.length, 1);

  await db.query("UPDATE public.club_rating_sessions SET status='completed' WHERE id=$1", [session]);
  await assert.rejects(db.query("SELECT public.add_club_rating_session_player($1,NULL,'No creation','never@example.com')", [session]), /no longer accept players/);
  assert.equal((await db.query("SELECT id FROM public.club_rating_players")).rows.length, 1);
});
