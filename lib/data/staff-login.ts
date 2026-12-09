import { isStaffFacility, staffFacilities, type StaffFacility } from "@/lib/data/staff-facilities";

export const OPERATIONS_HUB_ORIGIN = "https://leagues.zz2pickleball.com";

export function staffLoginLocation(value: unknown) {
  if (!isStaffFacility(value)) return undefined;
  return staffFacilities.find(({ code }) => code === value);
}

export function staffLocationLoginPath(location: StaffFacility) {
  return `/login?location=${location}`;
}

export function staffLoginRedirectPath(next: string | null): string {
  if (!next?.startsWith("/") || next.startsWith("//")) return "/";

  let target: URL;
  try {
    target = new URL(next, OPERATIONS_HUB_ORIGIN);
  } catch {
    return "/";
  }
  if (
    target.origin !== OPERATIONS_HUB_ORIGIN ||
    target.pathname.startsWith("//") ||
    target.pathname === "/login" ||
    target.pathname === "/login/"
  ) {
    return "/";
  }

  return target.pathname + target.search + target.hash;
}
