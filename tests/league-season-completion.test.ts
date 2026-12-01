import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("season completion uses the current schedule and refuses open or missing sessions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table seasons (id uuid primary key, status text, end_date date);
      create table league_events (season_id uuid references seasons, event_date date, session_number int, status text);
      create table league_season_schedule (season_id uuid references seasons, event_date date, session_number int);
      create table league_listings (season_id uuid references seasons, status text, registration_sessions jsonb);
    `);
    await db.exec(await readFile("supabase/migrations/20261130190000_guard_league_season_completion.sql", "utf8"));

    const season = "3412daeb-24f3-403f-b727-88424e89baa8";
    await db.query("insert into seasons values ($1, 'draft', null)", [season]);
    await db.query("insert into league_season_schedule values ($1, '2026-12-05', 1), ($1, '2026-12-12', 2)", [season]);
    const finish = () => db.query("update seasons set status = 'complete' where id = $1", [season]);
    await assert.rejects(finish, /Finish all scheduled sessions/);
    await db.query("insert into league_events values ($1, '2026-12-05', 1, 'active')", [season]);
    await assert.rejects(finish, /Finish the running League Night/);
    await db.query("update league_events set status = 'complete' where season_id = $1", [season]);
    await assert.rejects(finish, /Finish all scheduled sessions/);
    await db.query("insert into league_listings values ($1, 'draft', $2::jsonb)", [season, JSON.stringify([
      { date: "2026-12-05", start_time: "09:00" }, { date: "2026-12-13", start_time: "09:00" },
      { date: "2026-12-13", start_time: "11:00" }, { date: "2026-12-13", start_time: "11:00" },
    ])]);
    await db.query("insert into league_events values ($1, '2026-12-13', 2, 'complete')", [season]);
    await assert.rejects(finish, /Finish all scheduled sessions/);
    await db.query("insert into league_events values ($1, '2026-12-13', 3, 'complete')", [season]);
    await finish();
    await finish();
    const result = await db.query("select status, end_date::text from seasons where id = $1", [season]);
    assert.deepEqual(result.rows, [{ status: "complete", end_date: "2026-12-13" }]);
    await assert.rejects(db.query("insert into league_events values ($1, '2026-12-15', 4, 'active')", [season]), /cannot be started/);
    assert.equal((await db.query("select * from league_events where season_id = $1", [season])).rows.length, 3);
  } finally {
    await db.close();
  }
});
