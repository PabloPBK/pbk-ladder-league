import { staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";

export const clubRatingWorkspacePath = "/admin/club-rating";
export const ratingClubCookie = "pbk-rating-club";

type FacilityAccess = { owner?: boolean; facilities?: StaffFacility[] };

export function poulsboRatingEnabled() {
  return process.env.PBK_POULSBO_RATING_ENABLED === "true" && staffFacilitiesEnabled();
}

export function isPoulsboRatingStaff(access: FacilityAccess) {
  return !access.owner && access.facilities?.includes("poulsbo") === true &&
    !access.facilities.includes("lynnwood");
}

export function ratingClubForStaff(access: FacilityAccess, selectedClub?: string): StaffFacility {
  if (isPoulsboRatingStaff(access) || (access.owner && selectedClub === "poulsbo")) return "poulsbo";
  return "lynnwood";
}

export function isClubRatingWorkspace(path: string) {
  return /^\/(?:admin|api)\/club-rating(?:\/|$)/.test(path);
}
