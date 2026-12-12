import assert from "node:assert/strict";
import { test } from "node:test";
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
    position: "Front desk", facilities: ["lynnwood", "poulsbo"], active: true, email_notifications: false,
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
