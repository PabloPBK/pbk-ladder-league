import assert from "node:assert/strict";
import test from "node:test";
import { pb101ActivityKey, preparePB101Activities, MAX_PB101_ACTIVITIES } from "../lib/data/pb101-attendance";

const guest = { trial_start_date: "2026-12-21", trial_end_date: "2026-12-28" };
const today = "2026-12-26";
const openPlay = { date: "2026-12-22", program: "beginner_pathway_open_play" };
const guided = { date: "2026-12-22", program: "guided_pb101_open_play" };
const paid = { date: "2026-12-24", program: "other", activityName: "Intermediate Open Play", chargeAmount: 25, paymentNotes: "At desk" };

test("PB101 prepares several activities and dates together, preserving included and paid activity rules", () => {
  const result = preparePB101Activities([openPlay, guided, { ...openPlay, date: "2026-12-23" }, paid], guest, today);
  if (!result.ok) throw new Error(result.message);
  assert.equal(result.ok, true);
  assert.equal(result.records.length, 4);
  assert.deepEqual(result.records[0], {
    attendance_date: "2026-12-22", program: openPlay.program, activity_name: null, attendance_status: "attended",
    is_included: true, charge_amount: 0, payment_status: "not_required", payment_notes: null,
  });
  assert.equal(result.records[3].charge_amount, 25);
  assert.equal(result.records[3].payment_status, "unpaid");
  assert.equal(result.records[3].payment_notes, "At desk");
});

test("PB101 rejects the whole batch when any date is invalid or outside the trial", () => {
  for (const date of ["2026-12-20", "2026-12-27", "2026-12-28", "2026-02-30", ""]) {
    const result = preparePB101Activities([openPlay, { ...guided, date }], guest, today);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.message, /^Activity 2:/);
  }
});

test("PB101 allows the final day of the trial but not its exclusive end date", () => {
  assert.equal(preparePB101Activities([{ ...openPlay, date: "2026-12-27" }], guest, "2026-12-28").ok, true);
  assert.equal(preparePB101Activities([{ ...openPlay, date: "2026-12-28" }], guest, "2026-12-28").ok, false);
});

test("PB101 detects duplicate standard activities and normalizes other activity names", () => {
  assert.equal(preparePB101Activities([openPlay, openPlay], guest, today).ok, false);
  assert.equal(preparePB101Activities([paid, { ...paid, activityName: " intermediate OPEN play " }], guest, today).ok, false);
  assert.equal(preparePB101Activities([paid, { ...paid, activityName: "Competitive Open Play" }], guest, today).ok, true);
  assert.equal(pb101ActivityKey(paid.date, paid.program, paid.activityName), pb101ActivityKey(paid.date, paid.program, " intermediate OPEN play "));
});

test("PB101 invalid amounts, missing activity name, invalid program, and empty or oversized lists fail validation", () => {
  for (const activity of [
    { ...paid, chargeAmount: undefined },
    { ...paid, chargeAmount: -1 },
    { ...paid, chargeAmount: Infinity },
    { ...paid, chargeAmount: 10001 },
    { ...paid, activityName: " " },
    { ...paid, program: "unknown" },
  ]) {
    assert.equal(preparePB101Activities([openPlay, activity], guest, today).ok, false);
  }
  assert.equal(preparePB101Activities([], guest, today).ok, false);
  assert.equal(preparePB101Activities(Array(MAX_PB101_ACTIVITIES + 1).fill(openPlay), guest, today).ok, false);
});
