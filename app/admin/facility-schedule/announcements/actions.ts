"use server";

import { revalidatePath } from "next/cache";
import { memberAnnouncementsMaxLength, memberSchedulePath, readMemberAnnouncements } from "@/lib/data/member-schedule";
import { isFrontDesk } from "@/lib/data/operations-role";
import { isStaffFacility, staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";
import { writeFacilitySchedule, getTVDatabase, readFacilitySchedule } from "@/lib/server/facility-schedule";
import { requireStaffUser } from "@/lib/server/require-auth";

type AnnouncementState = { saved: string; message?: string; error?: string };

export async function saveMemberAnnouncements(facility: StaffFacility, previous: AnnouncementState, form: FormData): Promise<AnnouncementState> {
  const saved = readMemberAnnouncements(previous.saved);
  try {
    if (!isStaffFacility(facility) || (facility === "poulsbo" && !staffFacilitiesEnabled())) throw new Error("STAFF_ACCESS_DENIED");
    const user = await requireStaffUser({ modules: ["facility"], level: "manage" }, facility);
    if (isFrontDesk(user)) throw new Error("STAFF_ACCESS_DENIED");
  } catch {
    return { saved, error: "Staff access is required to update public announcements." };
  }

  const submitted = form.get("announcement");
  if (typeof submitted !== "string" || submitted.length > memberAnnouncementsMaxLength) {
    return { saved, error: `Enter up to ${memberAnnouncementsMaxLength} characters.` };
  }
  const next = submitted.trim();

  try {
    const db = getTVDatabase();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const row = await readFacilitySchedule(db, facility);
      if (!row) return { saved, error: "The facility schedule is unavailable. Try again later." };

      const current = readMemberAnnouncements(row.schedule_data.guest_announcements);
      if (current !== saved && current !== next) {
        return { saved, error: "Another update was saved. Reload this page before saving your changes." };
      }
      if (current !== next) {
        const data = await writeFacilitySchedule(db, row, { ...row.schedule_data, guest_announcements: next });
        if (!data) continue;
      }

      revalidatePath(facility === "poulsbo" ? "/welcome/poulsbo/guest" : memberSchedulePath);
      return { saved: next, message: next ? "Announcements saved and visible on PBKNW.com." : "Public announcements cleared." };
    }
    return { saved, error: "The schedule was updated during the save. Try again." };
  } catch (error) {
    console.error("Unable to save public announcements", error);
    return { saved, error: "Unable to save public announcements. Try again." };
  }
}
