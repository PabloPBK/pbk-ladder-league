import { staffFacilities, staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";

export const clubRatingWorkspacePath = "/admin/club-rating";
export const ratingClubCookie = "pbk-rating-club";
export const ratingClubCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: 12 * 60 * 60,
} as const;

type FacilityAccess = { owner?: boolean; facilities?: StaffFacility[] };

export function poulsboRatingEnabled() {
  return process.env.PBK_POULSBO_RATING_ENABLED === "true" && staffFacilitiesEnabled();
}

export function isPoulsboRatingStaff(access: FacilityAccess) {
  return !access.owner && access.facilities?.includes("poulsbo") === true &&
    !access.facilities.includes("lynnwood");
}

export function ratingClubsForStaff(access: FacilityAccess): StaffFacility[] {
  return staffFacilities.flatMap(({ code }) => access.owner || access.facilities?.includes(code) ? [code] : []);
}

export function ratingClubForStaff(access: FacilityAccess, selectedClub?: string): StaffFacility {
  const clubs = ratingClubsForStaff(access);
  return clubs.find((club) => club === selectedClub) ?? clubs[0] ?? "lynnwood";
}

export function isClubRatingWorkspace(path: string) {
  return /^\/(?:admin|api)\/club-rating(?:\/|$)/.test(path);
}
