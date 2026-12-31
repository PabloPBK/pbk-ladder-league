import type { StaffSidebarProfile } from "./staff-sidebar-profile";
import { canUseStaffRoute, type StaffAccessContext } from "./staff-access-context";
import { canUseFacilityWorkspace, isPoulsboOperations } from "./staff-facilities";
import { staffRouteRule } from "./staff-route-access";
import { isFrontDeskWorkspace } from "./operations-role";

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
  activeFacility?: "lynnwood" | "poulsbo";
  poulsboRating?: boolean;
  frontDesk?: boolean;
  staffManagement?: boolean;
  profile?: StaffSidebarProfile;
  legacyRevenue?: boolean;
  legacyFacilityAdmin?: boolean;
};

export function locationLink<T extends { href: string }>(item: T, poulsbo: boolean): T {
  if (!poulsbo) return item;
  const paths: Record<string, string> = {
    "/admin/programs/facility": "/admin/poulsbo-operations",
    "/admin/facility-schedule": "/admin/poulsbo-operations/schedule",
    "/admin/facility-schedule/announcements": "/admin/poulsbo-operations/announcements",
  };
  return paths[item.href] ? { ...item, href: paths[item.href] } : item;
}

export function canShowOperationsShortcut(session: OperationsStaffSession | null, href: string, method = "GET"): boolean {
  if (!session?.activeStaffSession) return false;
  const { context, facilityAccessEnabled } = session;
  if (context && (!context.staff || context.suspended)) return false;
  if (href === "/") return true;
  if (session.frontDesk && !isFrontDeskWorkspace(href)) return false;
  if (href === "/admin/staff-management") return session.staffManagement === true;
  if (isPoulsboOperations(href)) {
    return !!(facilityAccessEnabled && context && (context.owner || context.facilities?.includes("poulsbo")) &&
      canUseStaffRoute(context, staffRouteRule(href, method)));
  }
  if (session.activeFacility === "poulsbo") {
    if (!facilityAccessEnabled || !context || (!context.owner && !context.facilities?.includes("poulsbo"))) return false;
    if (href === "/admin/club-rating") return !!session.poulsboRating && canUseStaffRoute(context, staffRouteRule(href, method));
    if (href !== eventWorkspace.href || session.poulsboRating) return false;
  }
  if (href === "/admin/programs/administration") {
    return session.staffManagement === true || canShowOperationsShortcut(session, "/admin/revenue");
  }
  if (!context?.managed) {
    if (href === "/admin/revenue" && !session.legacyRevenue) return false;
    if ((href === "/admin/tv-manager" || href === "/admin/open-play-no-shows") && !session.legacyFacilityAdmin) return false;
  }
  if (!context) return !facilityAccessEnabled;
  return canUseStaffRoute(context, staffRouteRule(href, method)) &&
    (!facilityAccessEnabled || canUseFacilityWorkspace(context, href));
}
