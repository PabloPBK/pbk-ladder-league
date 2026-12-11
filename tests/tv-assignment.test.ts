import assert from "node:assert/strict";
import { test } from "node:test";
import { savedTvAssignment, tvAssignmentValue } from "../lib/data/tv-assignment";

test("saved built-in TV modes match their dropdown value after reload", () => {
  for (const mode of ["daily_schedule", "dupr_season", "dupr_daily", "zz2_circuit", "milp_circuit", "circuit_rotation"]) {
    assert.equal(savedTvAssignment({ display_mode: mode, presentation_id: null }), tvAssignmentValue(mode));
    assert.equal(savedTvAssignment({ display_mode: mode, presentation_id: "previous-id" }), tvAssignmentValue(mode));
  }
});

test("custom presentations and unassigned TVs retain their dropdown value", () => {
  assert.equal(savedTvAssignment({ display_mode: "slideshow", presentation_id: "custom-id" }), "custom-id");
  assert.equal(savedTvAssignment({ display_mode: null, presentation_id: null }), "");
});
