import assert from "node:assert/strict";
import test from "node:test";
import {
  eligible,
  inLocation,
  isAudience,
  type Employee,
} from "../lib/data/training-audience";

const person = (
  id: string,
  facilities: Employee["facilities"],
  active = true,
  shared = false,
): Employee => ({ id, name: id, facilities, active, shared });
const people = [
  person("L", ["lynnwood"]),
  person("P", ["poulsbo"]),
  person("LP", ["poulsbo", "lynnwood"]),
  person("inactive", ["poulsbo"], false),
  person("desk", ["lynnwood"], true, true),
  person("none", []),
];
test("location assignment filters inactive and shared accounts and includes a dual-club employee once", () => {
  assert.deepEqual(
    eligible(people, "lynnwood").map((p) => p.id),
    ["L", "LP"],
  );
  assert.deepEqual(
    eligible(people, "poulsbo").map((p) => p.id),
    ["P", "LP"],
  );
  assert.deepEqual(
    eligible(people, "both").map((p) => p.id),
    ["L", "P", "LP"],
  );
});
test("existing assignments count in reports but cannot be assigned twice", () => {
  assert.deepEqual(
    eligible(people, "both", ["L", "LP"]).map((p) => p.id),
    ["P"],
  );
  assert.ok(
    inLocation(people[2], "lynnwood") && inLocation(people[2], "poulsbo"),
  );
  assert.equal(eligible(people, "lynnwood", ["L", "LP"]).length, 0);
});
test("manual assignments remain available and unrecognized audiences are rejected", () => {
  assert.deepEqual(
    eligible(people, "individual").map((p) => p.id),
    ["L", "P", "LP", "desk", "none"],
  );
  assert.ok(isAudience("both"));
  for (const bad of ["all", "constructor", null, 1])
    assert.equal(isAudience(bad), false);
});
