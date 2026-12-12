export const staffModules = [
  {
    "id": "leagues",
    "label": "Leagues"
  },
  {
    "id": "facility",
    "label": "Facility Operations"
  },
  {
    "id": "open_play",
    "label": "Open-play no-shows"
  },
  {
    "id": "tv",
    "label": "TV Display Manager"
  },
  {
    "id": "pb101",
    "label": "PB101+ Guest Journey"
  },
  {
    "id": "players",
    "label": "Player Management"
  },
  {
    "id": "club_rating",
    "label": "Club Rating"
  },
  {
    "id": "publishing",
    "label": "Event Publishing"
  },
  {
    "id": "communications",
    "label": "Staff Communications"
  },
  {
    "id": "revenue",
    "label": "League Revenue"
  }
] as const;

export const assignedStaffRoles = [
  {
    "id": "full_admin",
    "label": "Full Administrator"
  },
  {
    "id": "shift_manager",
    "label": "Shift Manager"
  },
  {
    "id": "module_manager",
    "label": "Module Manager"
  },
  {
    "id": "coach",
    "label": "Coach"
  },
  {
    "id": "front_desk",
    "label": "Front Desk Staff"
  },
  {
    "id": "read_only",
    "label": "Read Only"
  }
] as const;

export const staffPermissionLevels = [
  { id: "none", label: "No Access" },
  { id: "view", label: "View Only" },
  { id: "operate", label: "Operate" },
  { id: "manage", label: "Manage" },
] as const;

export type StaffModule = typeof staffModules[number]["id"];
export type StaffPermission = typeof staffPermissionLevels[number]["id"];
export type AssignedStaffRole = typeof assignedStaffRoles[number]["id"];
export type StaffPermissionMap = Record<StaffModule, StaffPermission>;
export type StaffPermissionOverrides = Partial<StaffPermissionMap>;
export type StaffRoleProfile = {
  user_id: string; role: AssignedStaffRole; overrides: StaffPermissionOverrides; revision: string;
};
export type StaffRoleTemplate = { role: AssignedStaffRole; defaults: StaffPermissionMap };

export function isStaffModule(value: unknown): value is StaffModule {
  return staffModules.some(({ id }) => id === value);
}
export function isStaffPermission(value: unknown): value is StaffPermission {
  return staffPermissionLevels.some(({ id }) => id === value);
}
export function isAssignedStaffRole(value: unknown): value is AssignedStaffRole {
  return assignedStaffRoles.some(({ id }) => id === value);
}

export function permitsStaffOperation(actual: unknown, required: Exclude<StaffPermission, "none">) {
  return isStaffPermission(actual) &&
    staffPermissionLevels.findIndex(({ id }) => id === actual) >= staffPermissionLevels.findIndex(({ id }) => id === required);
}
