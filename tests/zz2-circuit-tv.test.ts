import assert from "node:assert/strict";
import { test } from "node:test";
import {
  circuitTvPages, circuitTvPlaylist, circuitTvQr, circuitTvRefreshSeconds, circuitTvRotationMs,
  selectCircuitTvEvents, circuitTvUrls, type CircuitTvRecord,
} from "../lib/data/circuit-tv";

function event(id: string, fields: Partial<CircuitTvRecord> = {}): CircuitTvRecord {
  return {
    id, name: id, start_date: "2027-01-10", end_date: "2027-01-12",
    status: "published", publish_zz2: true, archived_at: null, is_zz2_circuit: true, is_milp: false, is_moneyball: false,
    registration_url: "https://pickleballtournaments.com/tournaments/" + id, registration_status: "open",
    logo_url: null, tournament_facilities: null, ...fields,
  };
}

test("the public Circuit TV schedule includes only approved public Circuit events with open registration links", () => {
  const events = selectCircuitTvEvents([
    event("later"), event("earlier", { start_date: "2027-01-09", registration_status: "coming_soon" }),
    event("invalid-url", { registration_url: "javascript:alert(1)" }),
    event("draft", { status: "draft" }), event("unpublished", { publish_zz2: false }),
    event("regular", { is_zz2_circuit: false }), event("dual-tag", { is_milp: true }),
    event("archived", { archived_at: "2027-01-04" }), event("completed", { status: "completed" }),
    event("ended", { start_date: "2027-01-01", end_date: "2027-01-03" }),
  ], new Date("2027-01-05T12:00:00Z"), "zz2");
  assert.deepEqual(events.map(({ id }) => id), ["earlier", "invalid-url", "later"]);
  assert.deepEqual(events.map(({ registration }) => registration), [
    null, null, "https://pickleballtournaments.com/tournaments/later",
  ]);
});

test("a screen shows up to four events and removes ended events at local midnight using the same snapshot", () => {
  const rows = [event("1", { end_date: "2027-01-10" }), ...["2", "3", "4", "5", "6"].map(id => event(id))];
  const before = new Date("2027-01-11T07:59:59Z");
  const after = new Date("2027-01-11T08:00:00Z");
  const events = selectCircuitTvEvents(rows, before, "zz2");
  assert.deepEqual(circuitTvPages(events, before).map(page => page.map(item => item.id)), [["1", "2", "3", "4"], ["5", "6"]]);
  assert.deepEqual(circuitTvPages(events, after).map(page => page.map(item => item.id)), [["2", "3", "4", "5"], ["6"]]);
  assert.equal(circuitTvRotationMs, 20_000);
  assert.equal(circuitTvRefreshSeconds, 86_400);
});

test("local QR generation gives each destination its own symbol with four clear modules on every side", () => {
  const circuit = circuitTvQr(circuitTvUrls.zz2);
  const registration = circuitTvQr(event("1").registration_url!);
  assert.ok(circuit && registration);
  assert.notEqual(circuit.path, registration.path);
  for (const qr of [circuit, registration]) {
    const coordinates = [...qr.path.matchAll(/M(\d+) (\d+)h/g)];
    assert.ok(coordinates.length > 0);
    for (const [, x, y] of coordinates) {
      assert.ok(Number(x) >= 4 && Number(x) < qr.size - 4);
      assert.ok(Number(y) >= 4 && Number(y) < qr.size - 4);
    }
  }
});

test("a combined TV interleaves circuit pages with their own tournament lists and prize details", () => {
  const now = new Date("2027-01-05T12:00:00Z");
  const rows = [
    ...["ZZ2 1", "ZZ2 2", "ZZ2 3", "ZZ2 4", "ZZ2 5"].map(name => event(name)),
    event("MiLP 1", { is_milp: true, is_zz2_circuit: false }),
    event("MiLP 2", { is_milp: true }),
    event("Regular", { is_zz2_circuit: false }),
  ];
  const pages = circuitTvPlaylist([
    { circuit: "zz2", snapshot: { events: selectCircuitTvEvents(rows, now, "zz2"), refreshedAt: 1 }, prize: "$4,000" },
    { circuit: "milp", snapshot: { events: selectCircuitTvEvents(rows, now, "milp"), refreshedAt: 1 }, prize: "$1,000" },
  ], now);
  assert.deepEqual(pages.map(page => [page.schedule.circuit, page.schedule.prize, page.events.map(item => item.id)]), [
    ["zz2", "$4,000", ["ZZ2 1", "ZZ2 2", "ZZ2 3", "ZZ2 4"]],
    ["milp", "$1,000", ["MiLP 1", "MiLP 2"]],
    ["zz2", "$4,000", ["ZZ2 5"]],
    ["milp", "$1,000", ["MiLP 1", "MiLP 2"]],
  ]);
  assert.deepEqual(circuitTvPlaylist([{ circuit: "milp", snapshot: null, prize: null }], now)[0].events, []);
});

test("the three-way TV pairs each schedule with its own page and keeps MoneyBall independent", () => {
  const now = new Date("2027-01-05T12:00:00Z");
  const rows = [
    event("Legacy MoneyBall name"),
    event("Cascadia Open", { is_moneyball: true, is_zz2_circuit: false }),
    event("Mixed teams", { is_moneyball: true, is_milp: true }),
    event("MoneyBall draft", { is_moneyball: true, status: "draft" }),
    event("MoneyBall archived", { is_moneyball: true, archived_at: "2027-01-01" }),
    event("MoneyBall private", { is_moneyball: true, publish_zz2: false }),
  ];
  const playlist = circuitTvPlaylist((["moneyball", "zz2", "milp"] as const).map(circuit => ({
    circuit, snapshot: { events: selectCircuitTvEvents(rows, now, circuit), refreshedAt: 1 }, prize: null,
  })), now);
  assert.deepEqual(playlist.map(page => [page.schedule.circuit, page.events.map(item => item.name)]), [
    ["moneyball", ["Cascadia Open", "Mixed teams"]],
    ["zz2", ["Legacy MoneyBall name"]],
    ["milp", ["Mixed teams"]],
  ]);
  assert.equal(circuitTvUrls.moneyball, "https://zz2pickleball.com/moneyball");
});
