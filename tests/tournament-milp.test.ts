import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PGlite } from "@electric-sql/pglite";
import { readTournamentForm } from "../lib/data/tournaments";
import MiLPEvents from "../zz2-site/app/milp/page";
import Tournaments from "../zz2-site/app/tournaments/page";

test("an explicit MiLP selection can be set or cleared without changing legacy form submissions", () => {
  const fields = { name: "League tournament", facility_id: "45f7bd2a-e74e-4fbb-82db-09ddb75655de", start_date: "2027-01-09", end_date: "2027-01-09" };
  assert.equal(readTournamentForm({ ...fields, is_milp: true }).values?.is_milp, true);
  assert.equal(readTournamentForm({ ...fields, is_milp: false }).values?.is_milp, false);
  assert.ok(!Object.hasOwn(readTournamentForm(fields).values!, "is_milp"));
  assert.match(readTournamentForm({ ...fields, is_milp: "false" }).error ?? "", /MiLP selection/);
});

test("the MiLP migration categorizes existing names without changing publication", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE TABLE tournaments (id integer, name text, status text, publish_zz2 boolean);
    INSERT INTO tournaments VALUES
      (1, 'MiLP Mixed v3', 'published', true),
      (2, 'Minor League Pickleball - Poulsbo', 'draft', false),
      (3, 'Similp Winter Cup', 'published', true),
      (4, 'Lynnwood Open', 'published', true);
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261209164847_tournament_milp_category.sql", import.meta.url), "utf8"));
  assert.deepEqual((await db.query("SELECT id, status, publish_zz2, is_milp FROM tournaments ORDER BY id")).rows, [
    { id: 1, status: "published", publish_zz2: true, is_milp: true },
    { id: 2, status: "draft", publish_zz2: false, is_milp: true },
    { id: 3, status: "published", publish_zz2: true, is_milp: false },
    { id: 4, status: "published", publish_zz2: true, is_milp: false },
  ]);
});

test("ZZ2 shows a marked event on both pages and keeps other events on the general listing", async (t) => {
  const feed = "https://tournaments.example.invalid/feed";
  const previous = process.env.TOURNAMENT_FEED_URL;
  process.env.TOURNAMENT_FEED_URL = feed;
  t.after(() => {
    if (previous === undefined) delete process.env.TOURNAMENT_FEED_URL;
    else process.env.TOURNAMENT_FEED_URL = previous;
  });
  const shared = { start_date: "2027-01-09", end_date: "2027-01-09", registration_status: "coming_soon", registration_url: null };
  t.mock.method(globalThis, "fetch", async (url: RequestInfo | URL, options?: RequestInit) => {
    assert.equal(url, feed);
    assert.equal(options?.cache, "no-store");
    return Response.json({ tournaments: [
      { ...shared, id: "marked", name: "Team Pickleball Classic", is_milp: true },
      { ...shared, id: "unmarked", name: "MiLP name only", is_milp: false },
    ] });
  });
  const all = renderToStaticMarkup(await Tournaments());
  const milp = renderToStaticMarkup(await MiLPEvents());
  assert.match(all, /Team Pickleball Classic/);
  assert.match(all, /MiLP name only/);
  assert.match(milp, /Team Pickleball Classic/);
  assert.match(milp, /href="\/tournaments\/marked"/);
  assert.match(milp, /Registration Coming Soon/);
  assert.doesNotMatch(milp, /MiLP name only/);
});
