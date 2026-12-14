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

test("hub links and submenu items require their own module permission", () => {
  const session = staff({ permissions: { facility: "view", players: "view" } as StaffPermissionMap });
  for (const href of ["/admin/programs/facility", "/admin/facility-schedule", "/admin/programs/players", "/admin/player-directory"]) {
    assert.equal(canShowOperationsShortcut(session, href), true, href);
  }
  for (const href of ["/leagues", "/admin", "/admin/tv-manager", "/admin/open-play-no-shows",
    "/admin/pb101", "/admin/club-rating", "/admin/programs/administration", "/admin/staff-management", "/admin/revenue", events, circuit]) {
    assert.equal(canShowOperationsShortcut(session, href), false, href);
  }
  assert.equal(canShowOperationsShortcut(staff({ permissions: { tv: "view" } as StaffPermissionMap }), "/admin/tv-manager"), true);
  assert.equal(canShowOperationsShortcut(session, "/admin/facility-schedule", "POST"), false);
  assert.equal(canShowOperationsShortcut(staff({ permissions: { facility: "operate" } as StaffPermissionMap }), "/admin/facility-schedule", "POST"), true);
  assert.equal(canShowOperationsShortcut(staff({ permissions: { revenue: "view" } as StaffPermissionMap }), "/admin/programs/administration"), true);
  assert.equal(canShowOperationsShortcut({ ...staff(), staffManagement: true }, "/admin/programs/administration"), true);
  assert.equal(canShowOperationsShortcut(null, "/leagues"), false);
});

test("navigation respects legacy grants, the front desk workspace, and Poulsbo rating scope", () => {
  const legacy = staff({ managed: false, permissions: null });
  assert.equal(canShowOperationsShortcut(legacy, "/admin/tv-manager"), false);
  assert.equal(canShowOperationsShortcut({ ...legacy, legacyFacilityAdmin: true }, "/admin/tv-manager"), true);
  assert.equal(canShowOperationsShortcut({ ...legacy, legacyRevenue: true }, "/admin/revenue"), true);
  const frontDesk = { ...legacy, frontDesk: true };
  assert.equal(canShowOperationsShortcut(frontDesk, "/leagues"), true);
  assert.equal(canShowOperationsShortcut(frontDesk, "/admin/facility-schedule"), false);
  const rating = { ...staff({ facilities: ["poulsbo"], permissions: { club_rating: "view", publishing: "view" } as StaffPermissionMap }), poulsboRatingOnly: true };
  assert.equal(canShowOperationsShortcut(rating, "/admin/club-rating/players"), true);
  assert.equal(canShowOperationsShortcut(rating, events), false);
});
