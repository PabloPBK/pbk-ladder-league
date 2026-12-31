import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";

export const staffFacilities = [
  { code: "lynnwood", label: "Lynnwood" },
  { code: "poulsbo", label: "Poulsbo" },
] as const;

export type StaffFacility = typeof staffFacilities[number]["code"];
type FacilityScope = { owner?: boolean; facilities?: StaffFacility[] };

export function staffFacilitiesEnabled() {
  return process.env.PBK_STAFF_FACILITY_ACCESS_ENABLED === "true" && staffLifecycleEnabled();
}

export function isStaffFacility(value: unknown): value is StaffFacility {
  return staffFacilities.some(({ code }) => code === value);
}

export function isTournamentWorkspace(path: string) {
  return path === "/admin/events" || /^\/admin\/events\/tournaments(?:\/|$)/.test(path) ||
    /^\/api\/(?:tournaments|tournament-facilities)(?:\/|$)/.test(path);
}

export function scheduleFacility(params: URLSearchParams) {
  const values = params.getAll("facility");
  if (!values.length) return "lynnwood";
  return values.length === 1 && isStaffFacility(values[0]) ? values[0] : null;
}

export function isPoulsboOperations(path: string) {
  return /^\/admin\/poulsbo-operations(?:\/(?:schedule|announcements))?$/.test(path);
}

export function canUseFacilityWorkspace(scope: FacilityScope, path: string) {
  if (scope.owner || scope.facilities?.includes("lynnwood")) return true;
  return scope.facilities?.includes("poulsbo") === true && isTournamentWorkspace(path);
}
