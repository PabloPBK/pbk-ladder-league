import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestOpenPlayForRoster } from "../lib/data/open-play-no-show-schedule";

const schedule = [
  { name: "Competitive · Open Play", start: "17:00", end: "19:00" },
  { name: "Competitive · Open Play", start: "19:00", end: "21:00" },
  { name: "Intermediate · Open Play", start: "17:00", end: "19:00" },
  { name: "Intermediate · Open Play", start: "19:00", end: "21:00" },
  { name: "3.5+ · Open Play", start: "19:00", end: "21:00" },
];

test("suggests matches for recognizable PodPlay filenames with shared times or levels", () => {
  assert.equal(suggestOpenPlayForRoster("comp 5to7.csv", schedule), schedule[0]);
  assert.equal(suggestOpenPlayForRoster("comp7to9.csv", schedule), schedule[1]);
  assert.equal(suggestOpenPlayForRoster("int5to7.csv", schedule), schedule[2]);
  assert.equal(suggestOpenPlayForRoster("Intermediate Open Play 7 PM - 9 PM.CSV", schedule), schedule[3]);
  assert.equal(suggestOpenPlayForRoster("3.5+7to9.csv", schedule), schedule[4]);
});

test("asks staff to match generic filenames, repeated levels, and conflicting time ranges", () => {
  assert.equal(suggestOpenPlayForRoster("Unknown-87.csv", schedule), undefined);
  assert.equal(suggestOpenPlayForRoster("5to7.csv", schedule), undefined);
  assert.equal(suggestOpenPlayForRoster("Competitive Open Play.csv", schedule), undefined);
  assert.equal(suggestOpenPlayForRoster("comp 5 AM to 7 AM.csv", schedule), undefined);
  assert.equal(suggestOpenPlayForRoster("comp 5to8.csv", schedule), undefined);
  assert.equal(suggestOpenPlayForRoster("Unknown-87.csv", [schedule[2]]), schedule[2]);
});
