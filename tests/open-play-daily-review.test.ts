import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { dailyReviewRange, type DailyReviewSummary } from "../lib/data/open-play-daily-review";
import { staffRouteRule } from "../lib/data/staff-route-access";

const lynnwood = "00000000-0000-4000-8000-000000000001";
const poulsbo = "00000000-0000-4000-8000-000000000002";
const actor = "00000000-0000-4000-8000-000000000003";

test("daily history defaults to the previous 30 Pacific dates and can navigate to older dates", () => {
  assert.deepEqual(dailyReviewRange("2027-02-01"), {
    start: "2027-01-02", end: "2027-01-31", older: "2027-01-01", newer: null,
  });
  assert.deepEqual(dailyReviewRange("2026-12-11"), {
    start: "2026-11-26", end: "2026-12-10", older: null, newer: null,
  });
  assert.deepEqual(dailyReviewRange("2027-02-01", "2027-01-01"), {
    start: "2026-12-03", end: "2027-01-01", older: "2026-12-02", newer: "2027-01-31",
  });
  assert.equal(dailyReviewRange("2027-02-01", "2027-02-02").end, "2027-01-31");
  assert.deepEqual(staffRouteRule("/api/open-play-no-shows/daily-review", "POST"), { modules: ["open_play"], level: "manage", program: "no_show_tools" });
  assert.deepEqual(staffRouteRule("/api/open-play-no-shows/import", "POST"), { modules: ["open_play"], level: "operate", program: "no_show_tools" });
});

test("daily review tracks uploads and audited state transitions without touching charge records", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create table public.tournament_facilities(id uuid primary key);
    insert into public.tournament_facilities values ('${lynnwood}'), ('${poulsbo}');
  `);
  for (const file of [
    "20261125174547_open_play_no_shows", "20261125183519_open_play_no_show_reversals",
    "20261125194037_track_open_play_roster_uploads", "20261202225259_open_play_date_only_rosters",
    "20261211233842_open_play_daily_review_history",
  ]) await db.exec(await readFile(new URL("../supabase/migrations/" + file + ".sql", import.meta.url), "utf8"));

  const range = async (facility = lynnwood) => (await db.query<{ summary: DailyReviewSummary }>(
    "select public.open_play_daily_review_summary($1, '2026-12-01', '2026-12-08') as summary", [facility],
  )).rows[0].summary;
  const row = async (date: string, facility = lynnwood) => (await range(facility)).rows.find(r => r.session_date === date)!;
  const change = async (date: string, action: string, version: number, facility = lynnwood) =>
    (await db.query<{ status: string }>("select public.change_open_play_daily_review($1,$2,$3,$4,$5,'Fixture Manager') as status",
      [facility, date, action, version, actor])).rows[0].status;
  const roster = async (date: string, players: object[], facility = lynnwood) =>
    (await db.query<{ result: { added: number; duplicates: number } }>(
      "select public.import_open_play_no_show_date_roster($1,$2,$3,'fixture.csv',$4) as result",
      [facility, actor, date, JSON.stringify(players)],
    )).rows[0].result;
  const player = { player_name: "Fixture Player", player_email: "fixture@example.org", player_key: "email:fixture@example.org" };
  const zero = "2026-12-03";
  const charged = "2026-12-04";
  const legacy = "2026-12-05";

  await db.exec("set role service_role");
  assert.equal((await row(zero)).status, "not_imported");
  assert.equal(await change(zero, "complete", 0), "completed");
  assert.equal((await row(zero)).completed_by_name, "Fixture Manager");
  assert.equal((await range()).last_completed_date, zero);
  assert.equal(await change(zero, "complete", 0), "changed");
  assert.equal(await change(zero, "reopen", 1), "reopened");
  assert.equal((await row(zero)).status, "not_imported");

  assert.deepEqual(await roster(zero, []), { added: 0, duplicates: 0 });
  assert.equal((await row(zero)).status, "needs_confirmation");
  assert.equal(await change(zero, "complete", 2), "changed");
  assert.equal(await change(zero, "complete", 3), "completed");
  assert.deepEqual(await roster(zero, []), { added: 0, duplicates: 0 });
  assert.equal((await row(zero)).status, "needs_confirmation");
  assert.equal((await range()).last_completed_date, null);

  await roster(charged, [player]);
  assert.equal(await change(charged, "complete", 1), "pending");
  assert.equal((await row(charged)).pending, 1);
  await db.query(`update public.open_play_no_shows set status='charged', claimed_by=$1, staff_name='Fixture Manager',
    claimed_at=now(), resolved_at=now(), charge_cents=800 where session_date=$2`, [actor, charged]);
  assert.equal((await row(charged)).status, "needs_confirmation");
  assert.equal(await change(charged, "complete", 1), "completed");
  assert.deepEqual(await roster(charged, [player]), { added: 0, duplicates: 1 });
  assert.equal((await row(charged)).status, "needs_confirmation");
  assert.equal((await row(charged)).charged, 1);
  assert.deepEqual((await db.query("select status,charge_cents,reversal_cents from public.open_play_no_shows")).rows,
    [{ status: "charged", charge_cents: 800, reversal_cents: null }]);
  assert.equal((await row(charged, poulsbo)).status, "not_imported");

  assert.equal(await change(legacy, "complete", 0), "completed");
  await db.query("select public.import_open_play_no_show_rosters($1,$2,$3)", [lynnwood, actor, JSON.stringify([{
    session_date: legacy, session_time: "09:00", session_end: "10:00", session_name: "Fixture Open Play", source_file: "legacy.csv", file_order: 0, players: [],
  }])]);
  assert.equal((await row(legacy)).status, "needs_confirmation");
  assert.deepEqual((await db.query("select action from public.open_play_daily_review_history where session_date=$1 order by id", [zero])).rows,
    [{ action: "completed" }, { action: "reopened" }, { action: "completed" }, { action: "reopened_by_import" }]);
  await assert.rejects(db.query("delete from public.open_play_daily_review_history"), /permission denied/);
  await assert.rejects(db.query("select public.record_open_play_daily_import($1,$2,$3)", [lynnwood, zero, actor]), /permission denied/);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("reset role; set role " + role);
    await assert.rejects(range(), /permission denied/);
    await assert.rejects(change(zero, "complete", 5), /permission denied/);
    await assert.rejects(db.query("select * from public.open_play_daily_reviews"), /permission denied/);
    await assert.rejects(db.query("select * from public.open_play_daily_review_history"), /permission denied/);
  }
});
