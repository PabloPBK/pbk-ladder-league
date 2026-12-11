import assert from "node:assert/strict";
import { test } from "node:test";
import { recentOpenPlayDates, scheduledOpenPlays } from "../lib/data/open-play-no-show-schedule";

test("offers the prior 30 local calendar days across month and DST boundaries", () => {
  const dates = recentOpenPlayDates("2026-11-02");
  assert.equal(dates.length, 30);
  assert.deepEqual(dates.slice(0, 3), ["2026-11-01", "2026-10-31", "2026-10-30"]);
  assert.equal(dates.at(-1), "2026-10-03");
});

test("turns published open-play slots into distinct, chronological roster choices", () => {
  const slots = [
    { start: "14:30", end: "16:30", levels: [] },
    { start: "09:00", end: "11:00", levels: ["Beginner/PB101+", "Intermediate", "Intermediate", null] },
    { start: "07:00", end: "06:00", levels: [] },
    null,
  ];
  assert.deepEqual(scheduledOpenPlays(slots), [
    { start: "09:00", end: "11:00", name: "Beginner/PB101+ · Open Play" },
    { start: "09:00", end: "11:00", name: "Intermediate · Open Play" },
    { start: "14:30", end: "16:30", name: "Open Play" },
  ]);
});
