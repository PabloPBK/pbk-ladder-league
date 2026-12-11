import assert from "node:assert/strict";
import { test } from "node:test";
import { canShowOperationsShortcut, circuitWorkspace, eventWorkspace, type OperationsStaffSession } from "../lib/data/operations-navigation";
import type { StaffAccessContext } from "../lib/data/staff-access-context";
import type { StaffPermissionMap } from "../lib/data/staff-module-access";

function staff(changes: Partial<StaffAccessContext> = {}): OperationsStaffSession {
  return {
    activeStaffSession: true,
    facilityAccessEnabled: true,
    context: {
      staff: true, suspended: false, managed: true, facilities: ["lynnwood"],
      permissions: { publishing: "view" } as StaffPermissionMap, ...changes,
    },
  };
}

const events = eventWorkspace.href;
const circuit = circuitWorkspace.href;

test("publishing shortcuts follow module permissions and the existing facility boundary", () => {
  assert.equal(canShowOperationsShortcut(staff(), events), true);
  assert.equal(canShowOperationsShortcut(staff(), circuit), true);
  assert.equal(canShowOperationsShortcut(staff({ facilities: ["poulsbo"] }), events), true);
  assert.equal(canShowOperationsShortcut(staff({ facilities: ["poulsbo"] }), circuit), false);
  assert.equal(canShowOperationsShortcut(staff({ facilities: [] }), events), false);
  assert.equal(canShowOperationsShortcut(staff({ facilities: [], owner: true }), circuit), true);
  assert.equal(canShowOperationsShortcut(staff({ permissions: null }), events), false);
  assert.equal(canShowOperationsShortcut(staff({ permissions: null }), circuit), false);
  assert.equal(canShowOperationsShortcut(staff({ suspended: true }), events), false);
  assert.equal(canShowOperationsShortcut(null, circuit), false);
  assert.equal(canShowOperationsShortcut({ activeStaffSession: true, facilityAccessEnabled: false, context: null }, events), true);
});
