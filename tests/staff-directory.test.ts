import assert from "node:assert/strict";
import test from "node:test";
import { buildStaffDirectory, filterStaffDirectory } from "../lib/data/staff-directory";

const created_at = "2026-11-15T12:00:00Z";
const accounts = [
  { id: "owner", created_at, email: "owner@example.test", email_confirmed_at: created_at, user_metadata: { full_name: "Alex Owner" }, app_metadata: {} },
  { id: "desk", created_at, email: "desk@example.test", banned_until: "2027-01-01T00:00:00Z", user_metadata: {}, app_metadata: { operations_role: "front_desk" } },
  { id: "invite", created_at, email: "invite@example.test", invited_at: created_at, user_metadata: {}, app_metadata: {} },
  { id: "outsider", created_at, email: "outsider@example.test", user_metadata: {}, app_metadata: {} },
];

test("staff directory keeps existing grants separate and excludes non-staff accounts", () => {
  const directory = buildStaffDirectory(accounts, ["owner", "desk", "invite", "missing"].map(user_id => ({ user_id, created_at })),
    new Set(["owner"]), new Set(["desk"]), "owner", Date.parse("2026-12-08T00:00:00Z"));
  assert.equal(directory.length, 4);
  assert.equal(filterStaffDirectory(directory, " OUTSIDER ").length, 0);
  const [owner] = filterStaffDirectory(directory, " Alex ");
  assert.equal(owner.role, "Owner / Super Admin");
  assert.equal(owner.status, "Active");
  assert.deepEqual(owner.permissions, ["Staff workspace", "Facility Operations admin grant"]);
  const [desk] = filterStaffDirectory(directory, "DESK@example");
  assert.equal(desk.role, "Front Desk Staff");
  assert.equal(desk.status, "Suspended");
  assert.deepEqual(desk.permissions, ["League workspace", "League Revenue admin grant"]);
  assert.equal(directory.find(({ id }) => id === "invite")?.status, "Invited");
  assert.equal(directory.find(({ id }) => id === "missing")?.status, "Account unavailable");
});

test("saved staff profile takes precedence over the account's old display name", () => {
  const [entry] = buildStaffDirectory(accounts, [{
    user_id: "owner", created_at, first_name: "Ana María", last_name: "Del Rio", job_position: "Club Lead",
  }], new Set(), new Set(), "owner", Date.parse(created_at));
  assert.equal(entry.name, "Ana María Del Rio");
  assert.equal(entry.firstName, "Ana María");
  assert.equal(entry.lastName, "Del Rio");
  assert.equal(entry.position, "Club Lead");
  assert.equal(entry.email, "owner@example.test");
});
