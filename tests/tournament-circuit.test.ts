import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PGlite } from "@electric-sql/pglite";
import { circuitScheduleByYear, matchesTournamentClassification, readTournamentForm } from "../lib/data/tournaments";
import Tournaments from "../zz2-site/app/tournaments/page";
import CircuitTournaments from "../zz2-site/app/tournaments/circuit/page";
import CircuitRulesPage from "../zz2-site/app/tournaments/circuit/rules/page";

test("Circuit can be set or cleared independently of MiLP and registration", () => {
  const values = { name: "Fixture", facility_id: "45f7bd2a-e74e-4fbb-82db-09ddb75655de", start_date: "2027-02-01", end_date: "2027-02-01", is_milp: true };
  const marked = readTournamentForm({ ...values, is_zz2_circuit: true });
  assert.equal(marked.values?.is_zz2_circuit, true);
  assert.equal(marked.values?.is_milp, true);
  assert.equal(marked.values?.registration_url, null);
  assert.equal(readTournamentForm({ ...values, is_zz2_circuit: false }).values?.is_zz2_circuit, false);
  assert.equal(Object.hasOwn(readTournamentForm(values).values!, "is_zz2_circuit"), false);
  assert.match(readTournamentForm({ ...values, is_zz2_circuit: "false" }).error ?? "", /Circuit selection/);
});

test("classifications support overlapping flags and count scheduled Circuit events by facility and start year", () => {
  const regular = { is_zz2_circuit: false, is_milp: false };
  const both = { is_zz2_circuit: true, is_milp: true };
  const match = matchesTournamentClassification;
  assert.equal(match(regular, "all"), true);
  assert.equal(match(regular, "regular"), true);
  assert.equal(match(regular, "circuit"), false);
  assert.equal(match(both, "regular"), false);
  assert.equal(match(both, "milp"), true);
  assert.equal(match(both, "circuit"), true);

  const draft = { ...both, start_date: "2027-01-01", facility_id: "lynnwood", status: "draft", archived_at: null };
  const events = [
    draft,
    { ...draft, status: "published" },
    { ...draft, start_date: "2028-06-05", facility_id: "poulsbo" },
    { ...draft, archived_at: "2026-12-09T18:00:00Z" },
    { ...draft, status: "cancelled" },
    { ...draft, start_date: "2029-04-20", is_zz2_circuit: false },
  ];
  assert.deepEqual(circuitScheduleByYear(events, ""), [["2027", 2], ["2028", 1], ["2029", 0]]);
  assert.deepEqual(circuitScheduleByYear(events, "poulsbo"), [["2028", 1]]);
});

test("existing tournament records default to unclassified and retain their publication and logo", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE TABLE public.tournaments (name text, status text, logo_url text);
    INSERT INTO public.tournaments VALUES ('Known branded tournament', 'published', 'https://zz2pickleball.com/logo.png');
  `);
  await db.exec(await readFile(new URL("../supabase/migrations/20261209192054_tournament_zz2_circuit.sql", import.meta.url), "utf8"));
  assert.deepEqual((await db.query("SELECT * FROM public.tournaments")).rows, [
    { name: "Known branded tournament", status: "published", logo_url: "https://zz2pickleball.com/logo.png", is_zz2_circuit: false },
  ]);
  await db.exec("INSERT INTO public.tournaments(name, status) VALUES ('New draft','draft')");
  assert.equal((await db.query<{ is_zz2_circuit: boolean }>("SELECT is_zz2_circuit FROM public.tournaments WHERE name='New draft'")).rows[0].is_zz2_circuit, false);
});

test("a marked published event appears on the Circuit and general pages with its individual logo, gold border and linked Circuit badge", async t => {
  const originalFeed = process.env.TOURNAMENT_FEED_URL;
  process.env.TOURNAMENT_FEED_URL = "https://tournaments.example.invalid/feed";
  t.after(() => {
    if (originalFeed === undefined) delete process.env.TOURNAMENT_FEED_URL;
    else process.env.TOURNAMENT_FEED_URL = originalFeed;
  });
  const common = { start_date: "2027-02-01", end_date: "2027-02-01", registration_status: "coming_soon", registration_url: null };
  t.mock.method(globalThis, "fetch", async () => Response.json({ tournaments: [
    { ...common, id: "marked", name: "Gold Court Classic", is_zz2_circuit: true, logo_url: "https://zz2pickleball.com/individual-test-logo.png" },
    { ...common, id: "regular", name: "Regular Club Tournament", is_zz2_circuit: false, logo_url: null },
  ] }));
  const general = renderToStaticMarkup(await Tournaments());
  const circuit = renderToStaticMarkup(await CircuitTournaments());
  for (const page of [general, circuit]) {
    assert.match(page, /Gold Court Classic/);
    assert.doesNotMatch(page, /ZZ2%20Pura%20Vida%20Pickleball%20Logo\.png/);
    assert.match(page, /individual-test-logo\.png/);
    assert.match(page, /border-\[#b78113\]/);
    assert.match(page, /<a[^>]+aria-label="ZZ2 Tournament Circuit rules"[^>]*>(?:(?!<\/a>).)*ZZ2 Tournament Circuit(?:(?!<\/a>).)*\$\$\$<\/span><\/a>/);
    assert.match(page, /href="\/tournaments\/circuit\/rules"/);
    assert.doesNotMatch(page, /Prize Money Event/i);
    assert.match(page, /Registration Coming Soon/);
    assert.doesNotMatch(page, /\$[0-9]|annual prize pool/i);
  }
  assert.match(general, /Regular Club Tournament/);
  assert.doesNotMatch(circuit, /Regular Club Tournament/);
});


test("the rules page shows a placeholder until a safe destination is configured", t => {
  const previous = process.env.ZZ2_CIRCUIT_RULES_URL;
  t.after(() => {
    if (previous === undefined) delete process.env.ZZ2_CIRCUIT_RULES_URL;
    else process.env.ZZ2_CIRCUIT_RULES_URL = previous;
  });
  delete process.env.ZZ2_CIRCUIT_RULES_URL;
  assert.match(renderToStaticMarkup(CircuitRulesPage()), /Rules coming soon\./);
  for (const invalid of ["javascript:alert(1)", "https://zz2pickleball.com/tournaments/circuit/rules?return=1"]) {
    process.env.ZZ2_CIRCUIT_RULES_URL = invalid;
    assert.match(renderToStaticMarkup(CircuitRulesPage()), /Rules coming soon\./);
  }
  const expected = "https://rules.example.com/zz2/circuit";
  process.env.ZZ2_CIRCUIT_RULES_URL = expected;
  assert.throws(() => CircuitRulesPage(), (error: unknown) => {
    const digest = (error as { digest?: string }).digest;
    return Boolean(digest?.startsWith("NEXT_REDIRECT;") && digest.includes(expected));
  });
});
