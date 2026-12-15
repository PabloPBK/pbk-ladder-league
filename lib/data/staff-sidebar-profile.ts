import { staffFacilities, type StaffFacility } from "./staff-facilities";
import { normalizedStaffPosition } from "./staff-positions";

export type StaffSidebarProfile = {
  name: string;
  initials: string;
  position: string | null;
  facilities: string[];
};

export function staffSidebarProfile(
  account: { email?: string; user_metadata: Record<string, unknown> },
  staff: { first_name: string | null; last_name: string | null; job_position: string | null } | null,
  employee: { display_name: string; position: string; facilities: StaffFacility[] } | null,
  access: { owner?: boolean; facilities?: StaffFacility[] } | null,
): StaffSidebarProfile {
  const fullName = [
    employee?.display_name,
    [staff?.first_name?.trim(), staff?.last_name?.trim()].filter(Boolean).join(" "),
    account.user_metadata.full_name,
    account.user_metadata.name,
  ].find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim();
  const email = account.email?.trim();
  const words = fullName?.split(/\s+/) ?? email?.split("@")[0].split(/[._+-]+/) ?? [];
  const initials = (words.length > 1 ? [words[0], words[words.length - 1]] : words)
    .map(word => [...word][0] ?? "").join("").toLocaleUpperCase();
  const facilities = access?.facilities ?? employee?.facilities ?? [];

  return {
    name: fullName || email || "Staff account",
    initials: initials || "–",
    position: normalizedStaffPosition(employee?.position ?? "") ||
      normalizedStaffPosition(staff?.job_position ?? "") || null,
    facilities: staffFacilities.filter(({ code }) => access?.owner || facilities.includes(code)).map(({ label }) => label),
  };
}
