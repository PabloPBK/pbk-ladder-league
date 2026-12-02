import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PDFDocument } from "pdf-lib";
import { noShowRangeCsv, noShowReportTotals, type NoShowReportEvent } from "../lib/data/open-play-no-show-billing";
import { buildNoShowReportPdf } from "../lib/server/open-play-no-show-report-pdf";

const firstFacility = "00000000-0000-4000-8000-000000000123";
const secondFacility = "00000000-0000-4000-8000-000000000456";

test("report filters inclusive session dates or the exact Pacific action window, including DST", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.open_play_no_shows (
        id uuid default gen_random_uuid(), facility_id uuid not null, session_date date not null,
        session_time time not null default '06:00', session_name text not null default 'Open Play',
        player_name text not null, status text not null, resolved_at timestamptz, staff_name text default 'Casey Staff',
        notes text, charge_cents int, reversed_at timestamptz, reversal_staff_name text,
        reversal_cents int, reversal_reason text, skip_reason text
      );
      insert into public.open_play_no_shows
        (facility_id,session_date,player_name,status,resolved_at,charge_cents,reversed_at,reversal_cents,reversal_reason,reversal_staff_name,notes)
      values
        ('${firstFacility}','2026-10-31','Before midnight','charged','2026-11-01 06:59:59Z',1500,null,null,null,null,null),
        ('${firstFacility}','2026-10-31','At midnight','reversed','2026-11-01 07:00:00Z',1500,'2026-11-02 08:00:00Z',500,'Partial refund','Riley Staff',null),
        ('${firstFacility}','2026-11-01','At end of day','reversed','2026-11-02 07:59:59Z',null,'2026-11-02 07:59:59Z',0,'Attended','Jordan Staff','Checked with reception.'),
        ('${firstFacility}','2026-11-01','Next day','charged','2026-11-02 08:01:00Z',null,null,null,null,null,null),
        ('${secondFacility}','2026-11-01','Other club','charged','2026-11-02 07:50:00Z',800,null,null,null,null,null);
    `);
    const migrationDir = join(import.meta.dirname, "../supabase/migrations");
    const migration = (await readdir(migrationDir)).find((name) => name.endsWith("open_play_no_show_date_range_report.sql"));
    assert.ok(migration);
    await db.exec(await readFile(join(migrationDir, migration), "utf8"));
    async function report(start: string, end: string, session: boolean) {
      const result = await db.query<{ events: NoShowReportEvent[] }>(
        "select public.open_play_no_show_date_range_report($1,$2,$3,$4) as events", [firstFacility, start, end, session],
      );
      return result.rows[0].events;
    }
    const actions = await report("2026-11-01", "2026-11-01", false);
    assert.deepEqual(actions.map((entry) => [entry.event, entry.player_name]), [
      ["Charge", "At midnight"], ["Exception", "At end of day"],
    ]);
    assert.equal(actions[1].staff_name, "Jordan Staff");
    assert.equal(actions[1].notes, "Checked with reception.");
    const session = await report("2026-11-01", "2026-11-01", true);
    assert.deepEqual(session.map((entry) => entry.player_name), ["At end of day", "Next day"]);
    const range = await report("2026-11-01", "2026-11-02", false);
    assert.deepEqual(noShowReportTotals(range), {
      charges: 2, refunds: 1, exceptions: 1, chargeCents: 1500, refundCents: 500, netCents: 1000, unknownCharges: 1,
    });
    assert.doesNotMatch(JSON.stringify(range), /Before midnight|Other club/);
    assert.deepEqual((await db.query<{ events: NoShowReportEvent[] }>(
      "select public.open_play_no_show_daily_report($1,$2) as events", [firstFacility, "2026-11-01"],
    )).rows[0].events, actions);
    assert.equal((await db.query<{ allowed: boolean }>(
      "select has_function_privilege('authenticated','public.open_play_no_show_date_range_report(uuid,date,date,boolean)','EXECUTE') as allowed",
    )).rows[0].allowed, false);
    assert.deepEqual(await report("2026-12-01", "2026-12-02", true), []);
    const csv = noShowRangeCsv({ start: "2026-11-01", end: "2026-11-02", by: "recorded" }, range);
    assert.match(csv, /"2026-11-01","2026-11-02"/);
    assert.match(csv, /10,1\r$/m);
    assert.match(csv, /Riley Staff/);
    assert.match(csv, /Attended/);
  } finally {
    await db.close();
  }
});

test("PDF handles an empty range and paginates a full report with exception notes", async () => {
  const range = { start: "2026-11-01", end: "2026-11-30", by: "session" } as const;
  assert.equal((await PDFDocument.load(await buildNoShowReportPdf(range, []))).getPageCount(), 1);
  const event = {
    session_date: "2026-11-02", session_time: "08:00:00", session_name: "Open Play",
    player_name: "José Example", recorded_at: "2026-11-04T21:00:00Z",
    staff_name: "Casey Staff", notes: "Verified with the front desk.", reason: "Player attended.",
    event: "Exception", amount_cents: 0,
  } as const;
  const report = await PDFDocument.load(await buildNoShowReportPdf(range, new Array(28).fill(event)));
  assert.ok(report.getPageCount() >= 3);
});
