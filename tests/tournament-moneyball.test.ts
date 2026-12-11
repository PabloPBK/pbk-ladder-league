import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { renderToStaticMarkup } from "react-dom/server";
import { matchesTournamentClassification, readTournamentForm } from "../lib/data/tournaments";
import MoneyBall from "../zz2-site/app/moneyball/page";
import Tournaments from "../zz2-site/app/tournaments/page";

const base = {
  name: "Cascadia Open",
  facility_id: "45f7bd2a-e74e-4fbb-82db-09ddb75655de",
  start_date: "2027-04-10",
  end_date: "2027-04-11",
};

test("MoneyBall is an independent boolean and omitted updates preserve the existing designation", () => {
  const selected = readTournamentForm({ ...base, is_moneyball: true, is_zz2_circuit: false, is_milp: true });
  assert.equal(selected.values?.is_moneyball, true);
  assert.equal(selected.values?.is_zz2_circuit, false);
  assert.equal(selected.values?.is_milp, true);
  assert.equal(readTournamentForm({ ...base, is_moneyball: false }).values?.is_moneyball, false);
  assert.ok(!Object.hasOwn(readTournamentForm(base).values!, "is_moneyball"));
  assert.match(readTournamentForm({ ...base, is_moneyball: "true" }).error ?? "", /MoneyBall selection/);
  const row = { is_moneyball: true, is_milp: true, is_zz2_circuit: false };
  assert.equal(matchesTournamentClassification(row, "moneyball"), true);
  assert.equal(matchesTournamentClassification(row, "milp"), true);
  assert.equal(matchesTournamentClassification(row, "circuit"), false);
  assert.equal(matchesTournamentClassification(row, "regular"), false);
});

test("the migration leaves existing published records intact and defaults every record to unmarked", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create table public.tournaments(id int primary key, name text, status text, publish_zz2 boolean);
    insert into public.tournaments values (1, 'MoneyBall legacy', 'published', true);
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261211174457_tournament_moneyball_designation.sql", import.meta.url), "utf8"));
  await db.exec("insert into public.tournaments(id,name,status,publish_zz2) values (2,'New tournament','draft',false)");
  assert.deepEqual((await db.query("select * from public.tournaments order by id")).rows, [
    { id: 1, name: "MoneyBall legacy", status: "published", publish_zz2: true, is_moneyball: false },
    { id: 2, name: "New tournament", status: "draft", publish_zz2: false, is_moneyball: false },
  ]);
  await assert.rejects(db.exec("update public.tournaments set is_moneyball=null where id=1"), /not-null constraint/);
});

test("MoneyBall uses the shared feed designation across both public lists", async (t) => {
  const previousUrl = process.env.TOURNAMENT_FEED_URL;
  process.env.TOURNAMENT_FEED_URL = "https://feed.example";
  t.after(() => {
    if (previousUrl === undefined) delete process.env.TOURNAMENT_FEED_URL;
    else process.env.TOURNAMENT_FEED_URL = previousUrl;
  });
  const shared = {
    ...base,
    description: "Doubles competition",
    registration_status: "open",
    registration_url: "https://zz2pickleball.com/register",
    logo_url: "https://zz2pickleball.com/logo.png",
    tournament_facilities: { name: "Court Club", city: "Poulsbo", state: "WA" },
  };
  const event = { ...shared, id: "marked", is_moneyball: true, is_milp: true, is_zz2_circuit: true };
  const legacy = { ...shared, id: "legacy", name: "MoneyBall title only", is_moneyball: false };
  const feed = t.mock.method(globalThis, "fetch", async () => Response.json({ tournaments: [event, legacy] }));
  const dedicated = renderToStaticMarkup(await MoneyBall());
  const general = renderToStaticMarkup(await Tournaments());

  for (const page of [dedicated, general]) {
    assert.match(page, /Cascadia Open/);
    assert.match(page, /Court Club, Poulsbo, WA/);
    assert.match(page, /April 10–11, 2027/);
    assert.match(page, /Doubles competition/);
    assert.match(page, /href="https:\/\/zz2pickleball.com\/register"/);
    assert.match(page, /src="https:\/\/zz2pickleball.com\/logo.png"/);
    assert.match(page, /PNW MiLP Circuit/);
    assert.match(page, /ZZ2 Tournament Circuit/);
    assert.equal((page.match(/\$\$\$/g) ?? []).length, 3);
  }
  assert.doesNotMatch(dedicated, /MoneyBall title only/);
  assert.match(general, /MoneyBall title only/);

  event.is_moneyball = false;
  assert.doesNotMatch(renderToStaticMarkup(await MoneyBall()), /Cascadia Open/);
  assert.match(renderToStaticMarkup(await Tournaments()), /Cascadia Open/);
  assert.ok(feed.mock.calls.every(call => call.arguments[0] === process.env.TOURNAMENT_FEED_URL));
});
