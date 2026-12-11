import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { initialCircuitReview, milpPoints, parseCircuitStandings, previewCircuitTeams, type CircuitReview } from "../lib/data/circuit-import";

const key = (value: number) => "dddddddd-1234-4321-8000-" + String(value).padStart(12, "0");
const fixture = [
  "\uFEFFEvent,Date of Event,Placement,Points,Team Name,Player 1 Name,Player 1 DUPR ID,Player 2 Name,Player 2 DUPR ID,Player 6 Name,Player 6 DUPR ID",
  'v3 Mixed,Nov 14; 2026,1st Place,999,"North, Team",Player A,AAAA01,Player B,,Player C,INVALID',
  "v4,Nov 14; 2026,2nd Place,-2,South Team,Player A,AAAA01,,,,",
].join("\n");

test("reads the tournament export format and flags incomplete DUPR IDs without using source points", () => {
  const rows = parseCircuitStandings(fixture);
  assert.equal(rows[0].team, "North, Team");
  assert.equal(rows[0].date, "2026-11-14");
  assert.equal(rows[0].place, 1);
  assert.equal(rows[0].players.length, 3);
  assert.equal(rows[0].format, "v3 Mixed");
  assert.equal(rows[1].format, "v4");
  assert.equal(milpPoints(1, 4, true), 250);
  assert.equal(milpPoints(2, 4, true), 200);
  assert.equal(milpPoints(1, 3, true), 100);
  assert.equal(milpPoints(1, 4, false), 0);
  const review = initialCircuitReview(rows, [{ id: key(1), name: "Player A", dupr_id: "aaaa01", circuit_gender: null }]);
  assert.deepEqual(review[0].players, [key(1), null, null]);
  assert.equal(review[0].participated, null);
  const conflicted = initialCircuitReview(rows, [
    { id: key(1), name: "Player A", dupr_id: "AAAA01", circuit_gender: null },
    { id: key(2), name: "Another A", dupr_id: "AAAA01", circuit_gender: null },
  ]);
  assert.equal(conflicted[0].players[0], null);
  assert.throws(() => parseCircuitStandings(fixture + "\n" + fixture.split("\n")[1]), /Duplicate team result/);
  review[0].participated = review[1].participated = true;
  assert.equal(previewCircuitTeams(rows, review).results.filter((row) => row.counted).length, 1);
  rows[1].division = rows[0].division;
  assert.ok(previewCircuitTeams(rows, review).results.every((row) => row.duplicate));
});

test("authorizes publication, keeps only the best result, replaces corrected imports, and audits financial approvals", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const owner = key(99), operator = key(98), outsider = key(97), facility = key(96), other = key(95);
  const eventTournament = key(65);
  await db.exec(
    "create role anon; create role authenticated; create role service_role bypassrls;" +
    "create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
    "create table public.players(id uuid primary key,name text not null,dupr_id text);" +
    "create table public.tournaments(id uuid primary key,name text not null,start_date date not null,end_date date not null,facility_id uuid,is_milp boolean not null,is_zz2_circuit boolean not null default false,status text default 'published',archived_at timestamptz); grant select on public.tournaments to service_role;" +
    "create function public.current_staff_access_context() returns jsonb language sql stable as $$select jsonb_build_object(" +
    "'staff',auth.uid() is not null,'suspended',false,'owner',auth.uid()='" + owner + "','facilities',jsonb_build_array('lynnwood')," +
    "'permissions',jsonb_build_object('publishing',case when auth.uid()='" + owner + "' then 'manage' else 'operate' end))$$;" +
    "create function public.can_access_staff_tournament_facility(id uuid) returns boolean language sql stable as $$select case when auth.uid()='" + outsider + "' then id='" + other + "' else id='" + facility + "' end$$;"
  );
  await db.exec(await readFile(new URL("../supabase/migrations/20261211000342_circuit_management_phase_1.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../supabase/migrations/20261211180000_dual_circuit_management.sql", import.meta.url), "utf8"));
  await db.query("insert into public.tournaments(id,name,start_date,end_date,facility_id,is_milp,is_zz2_circuit) values($1,'Regular 2027','2027-03-01','2027-03-02',$2,false,true)", [key(67), facility]);
  await db.query("insert into public.tournaments(id,name,start_date,end_date,facility_id,is_milp) values($1,'2027 Open','2027-02-15','2027-02-16',$2,true)", [eventTournament, facility]);
  await db.query("insert into public.tournaments(id,name,start_date,end_date,facility_id,is_milp) values($1,'Historical','2026-11-13','2026-11-14',$2,true)", [key(66), facility]);
  for (let index = 1; index <= 16; index++) {
    await db.query("insert into public.players values($1,$2,$3)", [key(index), "Player " + index, "AAAA0" + index]);
  }
  const as = async (actor: string, role = "authenticated") => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor]);
    await db.exec("set role " + role);
  };
  const write = async (command: string, fields: Record<string, unknown>) =>
    (await db.query<{ result: { import_id?: string } }>("select public.circuit_write($1,$2) as result", [command, JSON.stringify(fields)])).rows[0].result;
  const publicData = async () => {
    await as("", "service_role");
    return (await db.query<{ data: { season: number; current_cents: number; standings: { name: string; points: number; results: { counted: boolean }[] }[] } }>(
      "select public.circuit_public_milp() as data",
    )).rows[0].data;
  };
  const starting = await publicData();
  assert.equal(starting.current_cents, 100000);
  assert.deepEqual(starting.standings, []);
  await as(owner);
  await assert.rejects(write("designate", { tournament_id: key(66) }), /2027 MiLP/);
  await write("designate", { tournament_id: eventTournament });
  const hub = (await db.query<{ data: { tournaments: { event_id: string | null; id: string }[] } }>(
    "select public.circuit_staff_data() as data",
  )).rows[0].data;
  const event = hub.tournaments.find((item) => item.id === eventTournament)!.event_id!;
  const teams = [1, 2, 3, 4, 5, 6, 7].map((number) => ({
    division: number <= 4 ? "Division A" : "Division B",
    date: "2027-02-15",
    team: "Team " + number,
    place: number <= 4 ? number : number - 4,
    format: "v4" as const,
    players: [{ name: "Player " + number, dupr: "AAAA0" + number }],
  }));
  teams[4].players = [{ name: "Player 1", dupr: "AAAA01" }];
  const initial: CircuitReview = Object.fromEntries(teams.map((team, index) => [index, {
    format: team.format,
    participated: null,
    players: [key(index === 4 ? 1 : index + 1)],
  }]));
  const imported = { event_id: event, filename: "test.csv", csv: "original fixture", teams, review: initial };
  const id = (await write("import", imported)).import_id!;
  assert.equal((await write("import", imported)).import_id, id);
  const draft = { event_id: event, import_id: id, revision: 1 };
  await assert.rejects(write("publish", draft), /Verify the format and participation/);
  await as(outsider);
  await assert.rejects(write("review", { ...draft, review: initial }), /outside your facility/);
  await as(operator);
  await assert.rejects(write("publish", draft), /permission is required/);
  await as("", "anon");
  await assert.rejects(write("publish", draft), /permission denied/);
  await assert.rejects(db.query("select original_csv from public.circuit_imports"), /permission denied/);
  await assert.rejects(db.query("select * from public.circuit_contributions"), /permission denied/);
  await assert.rejects(db.query("select * from public.circuit_player_classifications"), /permission denied/);

  const ready = Object.fromEntries(Object.entries(initial).map(([i, row]) => [i, { ...row, participated: true }]));
  const duplicate = { ...ready, 1: { ...ready[1], players: [key(1)] } };
  await as(operator);
  await write("review", { ...draft, review: duplicate });
  await assert.rejects(write("review", { ...draft, review: ready }), /draft changed/);
  await as(owner);
  await assert.rejects(write("publish", { ...draft, revision: 2 }), /Resolve and classify/);
  for (const index of [1, 2, 3, 4, 6, 7]) {
    await write("gender", { ...draft, revision: 2, player_id: key(index), gender: index % 2 ? "men" : "women" }).catch((error) => {
      if (index !== 2) throw error;
    });
  }
  await assert.rejects(write("publish", { ...draft, revision: 2 }), /listed more than once/);
  await write("review", { ...draft, revision: 2, review: ready });
  await write("gender", { ...draft, revision: 3, player_id: key(2), gender: "women" });
  await write("publish", { ...draft, revision: 3 });
  const withFirst = await publicData();
  const playerOne = withFirst.standings.find((row) => row.name === "Player 1")!;
  assert.equal(playerOne.points, 250);
  assert.equal(playerOne.results.length, 2);
  assert.equal(playerOne.results.filter((row) => row.counted).length, 1);
  assert.equal(withFirst.standings.find((row) => row.name === "Player 6")?.points, 100);

  await as(owner);
  await write("contribution", { event_id: event, cents: 25000, notes: "private note", status: "pending", revision: 0 });
  assert.equal((await publicData()).current_cents, 100000);
  await as(owner);
  await assert.rejects(write("contribution", { event_id: event, cents: 1000, status: "approved", revision: 0 }), /contribution changed/);
  await write("contribution", { event_id: event, cents: 27500, status: "approved", revision: 1 });
  assert.equal((await publicData()).current_cents, 127500);
  assert.doesNotMatch(JSON.stringify(await publicData()), /private note|dupr|recorded_by|original_csv/i);

  await as(owner);
  const correction = (await write("import", { ...imported, csv: "corrected fixture" })).import_id!;
  await write("review", { event_id: event, import_id: correction, revision: 1,
    review: { ...ready, 0: { ...ready[0], participated: false } } });
  await write("publish", { event_id: event, import_id: correction, revision: 2 });
  const corrected = await publicData();
  assert.equal(corrected.standings.find((row) => row.name === "Player 1")?.points, 100);
  await as(owner);
  const history = (await db.query<{ data: { status: string; original_csv: string } }>(
    "select public.circuit_staff_data($1) as data", [id],
  )).rows[0].data;
  assert.equal(history.status, "superseded");
  assert.equal(history.original_csv, "original fixture");
  await t.test("ZZ2 counts one finish in each doubles category without changing MiLP", async () => {
    await as(owner);
    await assert.rejects(write("designate", { circuit: "zz2", tournament_id: eventTournament }), /ZZ2 Circuit/);
    await assert.rejects(write("designate", { circuit: "milp", tournament_id: key(67) }), /MiLP/);
    await write("designate", { circuit: "zz2", tournament_id: key(67) });
    const zz2Hub = (await db.query<{ data: { tournaments: { event_id: string; id: string }[] } }>(
      "select public.circuit_staff_page('zz2') as data",
    )).rows[0].data;
    assert.deepEqual(zz2Hub.tournaments.map((x) => x.id), [key(67)]);
    const zz2Event = zz2Hub.tournaments[0].event_id;
    await assert.rejects(write("contribution", { circuit: "zz2", event_id: zz2Event }), /fixed championship/);
    const divisions = [
      { name: "Men 3.5", format: "Gender Doubles" as const, pairs: [[1, 3], [5, 7], [9, 11], [13, 15]] },
      { name: "Mixed 3.5", format: "Mixed Doubles" as const, pairs: [[1, 2], [3, 4], [5, 6], [7, 8]] },
      { name: "Men 50+", format: "Gender Doubles" as const, pairs: [[3, 7], [1, 5]] },
    ];
    const rows = divisions.flatMap(({ name, format, pairs }) => pairs.map((pair, index) => ({
      division: name, team: name + index, place: index + 1, format, date: null, partial: true, pair,
      players: pair.map((n) => ({ name: "Player " + n, dupr: "" })),
    })));
    const first: CircuitReview = Object.fromEntries(rows.map((row, i) => [i, { format: row.format, participated: null, players: row.pair.map(key) }]));
    const original = { circuit:"zz2", event_id: zz2Event, filename:"regular.csv", csv:"regular results", teams:rows, review:first };
    const zz2Import = (await write("import", original)).import_id!;
    const base = { circuit:"zz2", event_id: zz2Event, import_id: zz2Import };
    const played = Object.fromEntries(Object.entries(first).map(([i, value]) => [i, { ...value, participated: true }]));
    await write("review", { ...base, revision:1, review:played });
    await assert.rejects(write("publish", { ...base, revision:2 }), /full division coverage/);
    const confirmed = Object.fromEntries(Object.entries(played).map(([i, value]) => [i, { ...value, complete: true }]));
    await write("review", { ...base, revision:2, review:confirmed });
    await assert.rejects(write("publish", { ...base, revision:3 }), /Resolve and classify/);
    for (const index of [5, 8, 9, 11, 13, 15]) await write("gender", { ...base, revision:3, player_id:key(index), gender:index % 2 ? "men" : "women" });
    await write("publish", { ...base, revision:3 });
    const feed = async () => {
      await as("", "service_role");
      return (await db.query<{ data: { current_cents: number; standings: { name: string; gender: string; points: number; tournaments: number }[] } }>(
        "select public.circuit_public_standings('zz2') as data",
      )).rows[0].data;
    };
    const zz2 = await feed();
    assert.equal(zz2.current_cents, 400000);
    const one = zz2.standings.find((r) => r.name === "Player 1")!;
    assert.equal(one.points, 500);
    assert.equal(one.tournaments, 1);
    assert.ok(zz2.standings.some((r) => r.gender === "women"));
    assert.deepEqual(await publicData(), corrected);
    await as(owner);
    const changedId = (await write("import", { ...original, csv:"corrected regular results" })).import_id;
    await write("review", { ...base, import_id:changedId, revision:1, review:{ ...confirmed, 4:{ ...confirmed[4], place:2 } } });
    await write("publish", { ...base, import_id:changedId, revision:2 });
    assert.equal((await feed()).standings.find((r) => r.name === "Player 1")?.points, 450);
    assert.deepEqual(await publicData(), corrected);
    await as(outsider);
    assert.equal((await db.query<{data: unknown}>("select public.circuit_staff_page('zz2',$1) as data",[zz2Import])).rows[0].data,null);
  });

});
