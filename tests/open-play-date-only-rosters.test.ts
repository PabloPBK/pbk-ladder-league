import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

const facility = "00000000-0000-4000-8000-000000000111";
const staff = "00000000-0000-4000-8000-000000000222";
const date = "2026-11-30";
const player = { player_name: "Sample Player", player_email: "one@example.test", player_key: "email:one@example.test" };

test("date-only uploads keep no fabricated time and deduplicate repeated or historical reviews", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.open_play_no_shows (
        id uuid default gen_random_uuid(), facility_id uuid not null, session_date date not null, session_time time not null,
        session_name text not null, source_file text not null, imported_by uuid not null, player_name text not null,
        player_email text, player_key text not null, status text not null default 'pending',
        unique(facility_id,session_date,session_time,player_key)
      );
      grant usage on schema public to service_role;
      grant select,insert,update on public.open_play_no_shows to service_role;
    `);
    const dir = join(import.meta.dirname, "../supabase/migrations");
    const migration = (await readdir(dir)).find((name) => name.endsWith("open_play_date_only_rosters.sql"));
    assert.ok(migration);
    await db.exec(await readFile(join(dir, migration), "utf8"));
    const scope = async (sql: string, args: unknown[]) => (await db.query(sql, args)).rows;
    const importRoster = (day: string, filename: string, players: (typeof player | { player_name: string; player_email: null; player_key: string })[]) =>
      scope("select public.import_open_play_no_show_date_roster($1,$2,$3,$4,$5) as result",
        [facility, staff, day, filename, JSON.stringify(players)]);
    const insertLegacy = (day: string, time: string, status: string) =>
      scope(`insert into public.open_play_no_shows(facility_id,session_date,session_time,session_name,source_file,imported_by,player_name,player_email,player_key,status)
        values($1,$2,$3,'Competitive','legacy.csv',$4,$5,$6,$7,$8) returning id`,
      [facility, day, time, staff, player.player_name, player.player_email, player.player_key, status]);

    await db.exec("set role service_role");
    assert.equal((await insertLegacy("2026-11-29", "06:00", "charged")).length, 1);
    assert.equal((await insertLegacy("2026-11-29", "10:00", "charged")).length, 1);
    assert.deepEqual(await importRoster("2026-11-29", "re-export.csv", [player]), [{ result: { added: 0, duplicates: 1 } }]);
    assert.deepEqual(await importRoster(date, "unknown.csv", [player]), [{ result: { added: 1, duplicates: 0 } }]);
    assert.deepEqual(await importRoster(date, "renamed.csv", [{ ...player, player_name: "Renamed" }]), [{ result: { added: 0, duplicates: 1 } }]);
    assert.deepEqual(await importRoster(date, "missing-email.csv", [{ player_name: "SAMPLE   Player", player_email: null, player_key: "name:sample player" }]), [{ result: { added: 0, duplicates: 1 } }]);
    assert.equal((await insertLegacy(date, "18:00", "pending")).length, 0);
    assert.deepEqual(await importRoster(date, "another-player.csv", [{ ...player, player_email: "two@example.test", player_key: "email:two@example.test" }]), [{ result: { added: 1, duplicates: 0 } }]);
    assert.deepEqual(await importRoster("2026-12-01", "next-day.csv", [player]), [{ result: { added: 1, duplicates: 0 } }]);
    const entries = await scope("select session_time, session_name, source_file, status from public.open_play_no_shows where session_date=$1::date order by source_file", [date]);
    assert.deepEqual(entries, [
      { session_time: null, session_name: "Open Play", source_file: "another-player.csv", status: "pending" },
      { session_time: null, session_name: "Open Play", source_file: "unknown.csv", status: "pending" },
    ]);
    assert.deepEqual(await scope("select has_function_privilege('authenticated','public.import_open_play_no_show_date_roster(uuid,uuid,date,text,jsonb)','EXECUTE') as access", []), [{ access: false }]);
  } finally {
    await db.close();
  }
});
