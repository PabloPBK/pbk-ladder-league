import assert from "node:assert/strict";
import { test } from "node:test";
import { leagueCourtCutoffReached, linkedLeagueEndTime } from "../lib/data/league-court-display";
import { circuitTvFromLegacySession, legacyCircuitTvSessionId, savedTvAssignment, tvAssignmentValue, tvModesShowing } from "../lib/data/tv-assignment";

test("saved built-in TV modes match their dropdown value after reload", () => {
  for (const mode of ["daily_schedule", "dupr_season", "dupr_daily", "zz2_circuit", "milp_circuit", "circuit_rotation", "moneyball_events", "all_tournament_rotation"]) {
    assert.equal(savedTvAssignment({ display_mode: mode, presentation_id: null }), tvAssignmentValue(mode));
    assert.equal(savedTvAssignment({ display_mode: mode, presentation_id: "previous-id" }), tvAssignmentValue(mode));
  }
});

test("custom presentations and unassigned TVs retain their dropdown value", () => {
  assert.equal(savedTvAssignment({ display_mode: "slideshow", presentation_id: "custom-id" }), "custom-id");
  assert.equal(savedTvAssignment({ display_mode: null, presentation_id: null }), "");
});

test("MoneyBall refresh reaches the standalone and three-way modes only", () => {
  assert.deepEqual(tvModesShowing("moneyball"), ["moneyball_events", "all_tournament_rotation"]);
  assert.deepEqual(tvModesShowing("zz2"), ["zz2_circuit", "circuit_rotation", "all_tournament_rotation"]);
  assert.deepEqual(tvModesShowing("milp"), ["milp_circuit", "circuit_rotation", "all_tournament_rotation"]);
});

test("older TV players can open the assigned rotation through an allowlisted session URL", () => {
  const assignment = "all_tournament_rotation";
  const revision = legacyCircuitTvSessionId(assignment, "2026-12-11T19:00:00Z");
  assert.equal(circuitTvFromLegacySession(revision)?.path, "/tv/tournament-rotation");
  assert.notEqual(legacyCircuitTvSessionId(assignment, "2026-12-11T19:00:01Z"), revision);
  assert.equal(circuitTvFromLegacySession("tournament-display-unrecognized--0"), undefined);
  assert.equal(circuitTvFromLegacySession("../tournament-display-all_tournament_rotation--0"), undefined);
  assert.equal(circuitTvFromLegacySession("00000000-0000-4000-8000-000000000010"), undefined);
});

test("the court display cutoff follows the scheduled Pacific end time", () => {
  assert.equal(leagueCourtCutoffReached("2026-12-26", "11:00", new Date("2026-12-26T18:44:59Z")), false);
  assert.equal(leagueCourtCutoffReached("2026-12-26", "11:00", new Date("2026-12-26T18:45:00Z")), true);
  assert.equal(leagueCourtCutoffReached("2026-07-18", "11:00", new Date("2026-07-18T17:45:00Z")), true);
  assert.equal(leagueCourtCutoffReached("2026-12-26", "11:00", new Date("2026-12-26T03:00:00Z")), false);
  assert.equal(leagueCourtCutoffReached("2026-12-26", null, new Date("2026-12-27T19:00:00Z")), false);
});

test("the lobby schedule can override the registration time only for the linked session and day", () => {
  const schedule = { schedule_date: "2026-12-26", events: [
    { type: "League", start: "09:00", end: "11:00", leagueSnapshot: { eventId: "morning" } },
    { type: "League", start: "11:00", end: "13:00", leagueSnapshot: { eventId: "afternoon" } },
  ] };
  assert.equal(linkedLeagueEndTime(schedule, "afternoon", "2026-12-26"), "13:00");
  assert.equal(linkedLeagueEndTime(schedule, "afternoon", "2026-12-27"), null);
  assert.equal(linkedLeagueEndTime(schedule, "other", "2026-12-26"), null);
});
