import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { readTournamentForm, tournamentGroups } from "../lib/data/tournaments";
import { tournamentRegistration } from "../zz2-site/lib/tournament-contract";

const facility = "45f7bd2a-e74e-4fbb-82db-09ddb75655de";
const registrationUrl = "https://pickleballtournaments.com/tournaments";

test("registration can be announced before a valid registration URL is available", () => {
  const details = { name: "Tournament", facility_id: facility, start_date: "2027-01-09", end_date: "2027-01-09" };
  for (const status of ["coming_soon", "closed", "sold_out"]) {
    const result = readTournamentForm({ ...details, registration_status: status });
    assert.equal(result.values?.registration_url, null);
    assert.equal(result.values?.registration_status, status);
  }
  for (const registration_url of [undefined, "javascript:alert(1)", "https://example.com", "https://user:password@host.com"]) {
    assert.match(readTournamentForm({ ...details, registration_status: "open", registration_url }).error ?? "", /valid HTTP or HTTPS/);
  }
  const open = readTournamentForm({ ...details, registration_status: "open", registration_url: registrationUrl });
  assert.equal(open.values?.registration_url, registrationUrl);
  assert.ok(readTournamentForm({ ...details, start_date: "2027-02-30" }).error);
});

test("only an open event with a verified web link has an actionable registration button", () => {
  const labels = {
    coming_soon: "Registration Coming Soon",
    closed: "Registration Closed",
    sold_out: "Sold Out",
  } as const;
  for (const status of Object.keys(labels) as (keyof typeof labels)[]) {
    assert.deepEqual(tournamentRegistration({ registration_status: status, registration_url: registrationUrl }), { label: labels[status], url: null });
  }
  assert.deepEqual(tournamentRegistration({ registration_status: "open", registration_url: registrationUrl }), { label: "Register Now", url: registrationUrl });
  assert.deepEqual(tournamentRegistration({ registration_status: "open", registration_url: "https://example.com" }), { label: "Registration Closed", url: null });
});

test("dashboard counts use the same venue-filtered rows and respect local midnight", () => {
  const row = (facility_id: string, time_zone: string, status: string) => ({
    facility_id, status, tournament_facilities: { time_zone }, end_date: "2026-12-09",
  });
  const west = row("west", "America/Los_Angeles", "published");
  const east = row("east", "America/New_York", "published");
  const draft = row("west", "America/Los_Angeles", "draft");
  const now = new Date("2026-12-10T06:00:00Z");
  const all = tournamentGroups([west, east, draft], "", now);
  assert.deepEqual(all, { drafts: [draft], upcoming: [west], published: [west, east], past: [east], archived: [] });
  assert.deepEqual(tournamentGroups([west, east, draft], "west", now), { drafts: [draft], upcoming: [west], published: [west], past: [], archived: [] });
  assert.deepEqual(tournamentGroups([west, east, draft], "east", now), { drafts: [], upcoming: [], published: [east], past: [east], archived: [] });
  assert.deepEqual(tournamentGroups([west, east, draft], "empty", now), { drafts: [], upcoming: [], published: [], past: [], archived: [] });
});

test("registration migration preserves existing publication and supports a full publication lifecycle", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE TABLE tournament_facilities (id integer PRIMARY KEY);
    CREATE TABLE tournaments (
      id integer PRIMARY KEY, facility_id integer REFERENCES tournament_facilities,
      end_date date NOT NULL, status text NOT NULL DEFAULT 'draft',
      registration_url text, publish_zz2 boolean NOT NULL DEFAULT false
    );
    CREATE TABLE tournament_websites (id text PRIMARY KEY, is_connected boolean NOT NULL, website_url text);
    INSERT INTO tournament_facilities VALUES (1);
    INSERT INTO tournament_websites VALUES ('zz2',false,null), ('pbk_lynnwood',false,null);
    INSERT INTO tournaments VALUES
      (1,1,'2099-03-09','published','https://pickleballtournaments.com/tournaments',true),
      (2,1,'2000-01-01','published','https://pickleballtournaments.com/tournaments',true),
      (3,1,'2099-03-09','cancelled','https://pickleballtournaments.com/tournaments',false),
      (4,1,'2099-03-09','draft',null,false),
      (5,1,'2099-03-09','published','https://example.com',true);
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261209163142_tournament_registration_status.sql", import.meta.url), "utf8"));
  assert.deepEqual((await db.query("SELECT id, registration_status, publish_zz2 FROM tournaments ORDER BY id")).rows, [
    { id: 1, registration_status: "open", publish_zz2: true },
    { id: 2, registration_status: "closed", publish_zz2: true },
    { id: 3, registration_status: "closed", publish_zz2: false },
    { id: 4, registration_status: "coming_soon", publish_zz2: false },
    { id: 5, registration_status: "coming_soon", publish_zz2: true },
  ]);
  await db.exec("INSERT INTO tournaments(id, facility_id, end_date) VALUES (6,1,'2099-01-09')");
  await db.exec("UPDATE tournaments SET status='published',publish_zz2=true WHERE id=6");
  await assert.rejects(db.exec("UPDATE tournaments SET registration_status='open' WHERE id=6"), /tournament_open_registration_requires_url/);
  await db.query("UPDATE tournaments SET registration_status='open',registration_url=$1 WHERE id=6", [registrationUrl]);
  for (const status of ["closed", "sold_out"]) {
    await db.query("UPDATE tournaments SET registration_status=$1 WHERE id=6", [status]);
    assert.deepEqual((await db.query("SELECT status,publish_zz2,registration_status FROM tournaments WHERE id=6")).rows, [
      { status: "published", publish_zz2: true, registration_status: status },
    ]);
  }
  await db.exec("UPDATE tournaments SET status='draft',publish_zz2=false WHERE id=6");
  await db.exec("UPDATE tournaments SET status='published',publish_zz2=true WHERE id=6");
  assert.deepEqual((await db.query("SELECT status,registration_status FROM tournaments WHERE id=6")).rows, [
    { status: "published", registration_status: "sold_out" },
  ]);
  await db.exec("DELETE FROM tournaments WHERE id=6");
  assert.equal((await db.query("SELECT id FROM tournaments")).rows.length, 5);
  assert.deepEqual((await db.query("SELECT id,is_connected FROM tournament_websites ORDER BY id")).rows, [
    { id: "pbk_lynnwood", is_connected: false },
    { id: "zz2", is_connected: true },
  ]);
});
