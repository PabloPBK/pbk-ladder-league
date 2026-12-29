import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("corrects charged amounts atomically, keeps original details, and updates reports", async () => {
  const db = new PGlite();
  const facility = "00000000-0000-4000-8000-000000000001";
  const otherFacility = "00000000-0000-4000-8000-000000000002";
  const actor = "00000000-0000-4000-8000-000000000003";
  const id = "00000000-0000-4000-8000-000000000004";
  const pending = "00000000-0000-4000-8000-000000000005";
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create table public.tournament_facilities (id uuid primary key);
      insert into public.tournament_facilities values ('${facility}'), ('${otherFacility}');`);
    const dir = join(import.meta.dirname, "../supabase/migrations");
    const migrations = (await readdir(dir)).filter(name => name.includes("open_play_no_show") && !name.includes("daily_review")).sort();
    for (const migration of migrations) await db.exec(await readFile(join(dir, migration), "utf8"));
    await db.exec(`insert into public.open_play_no_shows
      (id,facility_id,session_date,session_time,session_name,player_name,player_key,source_file,imported_by,status,claimed_by,claimed_at,staff_name,resolved_at,charge_cents)
      values ('${id}','${facility}','2026-12-18','12:00','Open Play','Example player','name:example player','example.csv','${actor}','charged','${actor}', '2026-12-18T21:00Z','Original staff','2026-12-18T21:05Z',1500),
      ('${pending}','${facility}','2026-12-18','12:00','Open Play','Pending player','name:pending player','example.csv','${actor}','pending',null,null,null,null,null);`);
    async function correct(amount: number, version: number, status = "charged", targetFacility = facility, targetId = id) {
      const result = await db.query<{ outcome: string }>(
        "select public.correct_open_play_no_show_charge($1,$2,$3,$4,$5,$6,$7,$8) as outcome",
        [targetFacility,targetId,actor,"Manager","Corrected to match PodPlay",amount,version,status]);
      return result.rows[0].outcome;
    }
    assert.equal(await correct(1000,0), "saved");
    assert.equal(await correct(2000,0), "conflict");
    assert.equal(await correct(1000,1), "unchanged");
    assert.equal(await correct(2000,1), "saved");
    assert.equal(await correct(0,2), "invalid");
    assert.equal(await correct(500,2,"charged",otherFacility), "conflict");
    assert.equal(await correct(500,0,"charged",facility,pending), "conflict");
    const row = (await db.query<{ charge_cents: number; staff_name: string; status: string; charge_corrections: {previous_cents:number; corrected_cents:number; staff_name:string}[] }>(
      "select charge_cents, staff_name, status, charge_corrections from public.open_play_no_shows where id=$1",[id])).rows[0];
    assert.equal(row.charge_cents,2000);
    assert.equal(row.staff_name,"Original staff");
    assert.equal(row.status,"charged");
    assert.deepEqual(row.charge_corrections.map(c => [c.previous_cents,c.corrected_cents,c.staff_name]), [[1500,1000,"Manager"],[1000,2000,"Manager"]]);
    const groups = (await db.query<{ entries: { charge_cents: number; charge_corrections: unknown[] }[] }>(
      "select entries from public.open_play_no_show_player_groups($1,'charged',0,10,'Example')",[facility])).rows;
    assert.equal(groups[0].entries[0].charge_cents,2000);
    assert.equal(groups[0].entries[0].charge_corrections.length,2);
    const report = (await db.query<{ events: { event: string; amount_cents: number; recorded_at: string }[] }>(
      "select public.open_play_no_show_date_range_report($1,'2026-12-18','2026-12-18',false) as events",[facility])).rows[0].events;
    assert.equal(report.length,1);
    assert.equal(report[0].amount_cents,2000);
    assert.equal(new Date(report[0].recorded_at).toISOString(),"2026-12-18T21:05:00.000Z");
    await db.query("update public.open_play_no_shows set status='reversed',reversed_at='2026-12-19T21:00Z',reversal_cents=500,reversed_by=$2,reversal_staff_name='Manager',reversal_reason='Partial refund' where id=$1",[id,actor]);
    assert.equal(await correct(400,2,"reversed"),"below_refund");
    assert.equal(await correct(1000,2,"charged"),"conflict");
    assert.equal(await correct(1000,2,"reversed"),"saved");
    const netReport = (await db.query<{ events: {event: string;amount_cents:number}[] }>(
      "select public.open_play_no_show_date_range_report($1,'2026-12-18','2026-12-19',false) as events",[facility])).rows[0].events;
    assert.deepEqual(netReport.map(e=>[e.event,e.amount_cents]),[["Charge",1000],["Refund",500]]);
    const priv = await db.query<{ allowed: boolean }>(
      "select has_function_privilege('authenticated','public.correct_open_play_no_show_charge(uuid,uuid,uuid,text,text,integer,integer,text)','EXECUTE') as allowed");
    assert.equal(priv.rows[0].allowed,false);
  } finally { await db.close(); }
});
