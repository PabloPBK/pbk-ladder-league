import { canUseStaffRoute, type StaffAccessContext } from "./staff-access-context";
import { canUseFacilityWorkspace } from "./staff-facilities";
import { staffRouteRule } from "./staff-route-access";

export const eventWorkspace = {
  href: "/admin/events",
  label: "Add an Event",
  icon: "calendar-plus",
};

export const circuitWorkspace = {
  href: "/admin/circuit-management",
  label: "Circuit Management",
  icon: "trophy",
};

export type OperationsStaffSession = {
  activeStaffSession: boolean;
  context: StaffAccessContext | null;
  facilityAccessEnabled: boolean;
};

export function canShowOperationsShortcut(session: OperationsStaffSession | null, href: string) {
  if (!session?.activeStaffSession) return false;
  const { context, facilityAccessEnabled } = session;
  if (!context) return !facilityAccessEnabled;
  return canUseStaffRoute(context, staffRouteRule(href, "GET")) &&
    (!facilityAccessEnabled || canUseFacilityWorkspace(context, href));
}
