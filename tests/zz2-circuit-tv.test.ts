import assert from "node:assert/strict";
import { test } from "node:test";
import {
  circuitTvPages, circuitTvQr, circuitTvRefreshSeconds, circuitTvRotationMs,
  selectCircuitTvEvents, zz2CircuitUrl, type CircuitTvRecord,
} from "../lib/data/zz2-circuit-tv";

function event(id: string, fields: Partial<CircuitTvRecord> = {}): CircuitTvRecord {
  return {
    id, name: id, start_date: "2027-01-10", end_date: "2027-01-12",
    status: "published", publish_zz2: true, archived_at: null, is_zz2_circuit: true, is_milp: false,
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
  ], new Date("2027-01-05T12:00:00Z"));
  assert.deepEqual(events.map(({ id }) => id), ["earlier", "invalid-url", "later"]);
  assert.deepEqual(events.map(({ registration }) => registration), [
    null, null, "https://pickleballtournaments.com/tournaments/later",
  ]);
});

test("a screen shows up to four events and removes ended events at local midnight using the same snapshot", () => {
  const rows = [event("1", { end_date: "2027-01-10" }), ...["2", "3", "4", "5", "6"].map(id => event(id))];
  const before = new Date("2027-01-11T07:59:59Z");
  const after = new Date("2027-01-11T08:00:00Z");
  const events = selectCircuitTvEvents(rows, before);
  assert.deepEqual(circuitTvPages(events, before).map(page => page.map(item => item.id)), [["1", "2", "3", "4"], ["5", "6"]]);
  assert.deepEqual(circuitTvPages(events, after).map(page => page.map(item => item.id)), [["2", "3", "4", "5"], ["6"]]);
  assert.equal(circuitTvRotationMs, 20_000);
  assert.equal(circuitTvRefreshSeconds, 86_400);
});

test("local QR generation gives each destination its own symbol with four clear modules on every side", () => {
  const circuit = circuitTvQr(zz2CircuitUrl);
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
