import { staffSidebarProfile } from "../lib/data/staff-sidebar-profile";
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

test("navigation respects legacy grants and the front desk workspace", () => {
  const legacy = staff({ managed: false, permissions: null });
  assert.equal(canShowOperationsShortcut(legacy, "/admin/tv-manager"), false);
  assert.equal(canShowOperationsShortcut({ ...legacy, legacyFacilityAdmin: true }, "/admin/tv-manager"), true);
  assert.equal(canShowOperationsShortcut({ ...legacy, legacyRevenue: true }, "/admin/revenue"), true);
  const frontDesk = { ...legacy, frontDesk: true };
  assert.equal(canShowOperationsShortcut(frontDesk, "/leagues"), true);
  assert.equal(canShowOperationsShortcut(frontDesk, "/admin/facility-schedule"), false);
});

test("the sidebar uses the linked employee profile, with the staff account's facility assignments", () => {
  const login = { email: "login@example.org", user_metadata: {} };
  const staff = { first_name: "Mia", last_name: "Lee", job_position: "Coach" };
  const employee = { display_name: "Mia Lee-Garcia", position: "Front Desk", facilities: ["poulsbo"] } as const;
  assert.deepEqual(staffSidebarProfile(login, staff, { ...employee, facilities: ["poulsbo"] }, { facilities: ["lynnwood"] }), {
    name: "Mia Lee-Garcia", initials: "ML", position: "Front Desk", facilities: ["Lynnwood"],
  });
  assert.deepEqual(staffSidebarProfile(login, staff, null, { owner: true }).facilities, ["Lynnwood", "Poulsbo"]);
  assert.deepEqual(staffSidebarProfile(login, staff, { ...employee, facilities: ["poulsbo"] }, { facilities: [] }).facilities, []);
});

test("the sidebar falls back to the signed-in account and then its login email", () => {
  const login = { email: "court.staff@example.org", user_metadata: {} };
  assert.deepEqual(staffSidebarProfile(login, null, null, null), {
    name: "court.staff@example.org", initials: "CS", position: null, facilities: [],
  });
  assert.equal(staffSidebarProfile(login, { first_name: "Lin", last_name: "Wong", job_position: "Coach" }, null, null).name, "Lin Wong");
});

test("Poulsbo hub filters shared-account shortcuts without changing the employee's role", () => {
  const account = staff({ facilities: ["lynnwood", "poulsbo"], permissions: { club_rating: "view", leagues: "manage" } as StaffPermissionMap });
  account.activeFacility = "poulsbo";
  account.poulsboRating = true;
  assert.equal(canShowOperationsShortcut(account, "/admin/club-rating"), true);
  assert.equal(canShowOperationsShortcut(account, "/leagues"), false);
  assert.equal(canShowOperationsShortcut(account, "/admin/staff-management"), false);
  account.staffManagement = true;
  assert.equal(canShowOperationsShortcut(account, "/admin/staff-management"), true);
  account.activeFacility = "lynnwood";
  assert.equal(canShowOperationsShortcut(account, "/leagues"), true);
});

test("Poulsbo operations links honor facility assignment and separate editing from publishing notices", () => {
  const session = staff({ facilities: ["poulsbo"], permissions: { facility: "operate" } as StaffPermissionMap });
  session.activeFacility = "poulsbo";
  const path = "/admin/poulsbo-operations";
  assert.equal(canShowOperationsShortcut(session, path + "/schedule"), true);
  assert.equal(canShowOperationsShortcut(session, path + "/announcements"), false);
  assert.equal(canShowOperationsShortcut(session, "/admin/facility-schedule"), false);
  assert.equal(canShowOperationsShortcut(staff({ permissions: { facility: "manage" } as StaffPermissionMap }), path), false);
});
