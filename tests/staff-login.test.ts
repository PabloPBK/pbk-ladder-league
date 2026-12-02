import assert from "node:assert/strict";
import test from "node:test";
import { staffLoginRedirectPath } from "../lib/data/staff-login";

test("staff sign-in defaults to the Operations Hub", () => {
  assert.equal(staffLoginRedirectPath(null), "/");
  assert.equal(staffLoginRedirectPath("/"), "/");
});

test("protected destinations preserve their path, query, and fragment", () => {
  assert.equal(staffLoginRedirectPath("/admin?seasonId=6#setup"), "/admin?seasonId=6#setup");
  assert.equal(staffLoginRedirectPath("/admin/pb101/emails?view=history"), "/admin/pb101/emails?view=history");
  assert.equal(staffLoginRedirectPath("/leagues"), "/leagues");
});

test("invalid destinations and sign-in loops fall back to the Operations Hub", () => {
  for (const destination of [
    "", "/login?next=/admin", "/login/", "/other/../login",
    "/\\", "/\t/", "https://other.invalid", "//other.invalid", "/work/..//other.invalid",
  ]) {
    assert.equal(staffLoginRedirectPath(destination), "/");
  }
});
