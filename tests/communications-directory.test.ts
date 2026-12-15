import assert from "node:assert/strict";
import { test } from "node:test";
import { isStaffPositionChoice } from "../lib/data/staff-positions";
import { readEmployeeProfile } from "../lib/data/staff-communications";

function details() {
  const form = new FormData();
  form.set("display_name", "  Sample Employee  ");
  form.set("preferred_email", "  Contact@Example.org ");
  form.set("position", "Front desk");
  form.append("facilities", "poulsbo");
  form.append("facilities", "lynnwood");
  form.set("active", "on");
  form.set("staff_user_id", "00000000-0000-4000-8000-000000000001");
  return form;
}

test("employee profile normalizes email, persists both facilities, and keeps login separate", () => {
  assert.deepEqual(readEmployeeProfile(details()), {
    display_name: "Sample Employee", preferred_email: "contact@example.org",
    position: "Front Desk", facilities: ["lynnwood", "poulsbo"], active: true, email_notifications: false,
  });
});

test("employee profile rejects unknown facilities and records opt-in independently of active status", () => {
  const form = details();
  form.append("facilities", "other");
  assert.equal(readEmployeeProfile(form), null);
  form.delete("facilities");
  form.append("facilities", "poulsbo");
  form.delete("active");
  form.set("email_notifications", "on");
  assert.equal(readEmployeeProfile(form)?.email_notifications, true);
  assert.equal(readEmployeeProfile(form)?.active, false);
  form.set("preferred_email", "bad address");
  assert.equal(readEmployeeProfile(form), null);
});

test("Staff Access is retired as a position", () => {
  assert.equal(isStaffPositionChoice("Staff Access"), false);
  assert.equal(isStaffPositionChoice("Front Desk"), true);
  assert.equal(isStaffPositionChoice(""), true);
});

test("a secondary email is normalized and kept separate from the preferred address", () => {
  const form = details();
  form.set("secondary_email", " Alternate@Example.org ");
  assert.equal(readEmployeeProfile(form)?.secondary_email, "alternate@example.org");
  form.set("secondary_email", "contact@example.org");
  assert.equal(readEmployeeProfile(form), null);
  form.set("secondary_email", "");
  assert.equal(readEmployeeProfile(form)?.secondary_email, null);
});
