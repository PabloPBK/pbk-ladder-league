import { canUseStaffRoute, type StaffAccessContext } from "./staff-access-context";
import { canUseFacilityWorkspace } from "./staff-facilities";
import { staffRouteRule } from "./staff-route-access";
import { isFrontDeskWorkspace } from "./operations-role";
import { isClubRatingWorkspace } from "./club-rating-workspace";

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
  frontDesk?: boolean;
  poulsboRatingOnly?: boolean;
  staffManagement?: boolean;
  legacyRevenue?: boolean;
  legacyFacilityAdmin?: boolean;
};

export function canShowOperationsShortcut(session: OperationsStaffSession | null, href: string, method: "GET" | "POST" = "GET"): boolean {
  if (!session?.activeStaffSession) return false;
  const { context, facilityAccessEnabled } = session;
  if (context && (!context.staff || context.suspended)) return false;
  if (href === "/") return true;
  if (session.frontDesk && !isFrontDeskWorkspace(href)) return false;
  if (session.poulsboRatingOnly) return !!context && isClubRatingWorkspace(href) &&
    canUseStaffRoute(context, staffRouteRule(href, method));
  if (href === "/admin/staff-management") return session.staffManagement === true;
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
