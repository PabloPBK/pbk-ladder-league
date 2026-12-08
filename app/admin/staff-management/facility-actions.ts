"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data/league-listings";
import { isStaffFacility, staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import type { StaffActionResult } from "@/lib/data/staff-lifecycle";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function saveFacilityAssignments(_previous: StaffActionResult, form: FormData): Promise<StaffActionResult> {
  let owner;
  try {
    owner = await requireStaffManagementOwner();
  } catch {
    return { error: "Owner access is required." };
  }

  if (!staffFacilitiesEnabled()) return { error: "Facility assignments are unavailable." };
  const target = form.get("target");
  const next = form.getAll("facility");
  const expected = form.getAll("previous-facility");
  if (typeof target !== "string" || !isUuid(target) || target === owner.id ||
      !next.every(isStaffFacility) || !expected.every(isStaffFacility)) {
    return { error: "Choose a staff account and valid facilities." };
  }

  const { error } = await supabaseAdmin.rpc("save_staff_facilities", {
    actor: owner.id, target,
    new_facilities: [...new Set(next)].sort(),
    expected_facilities: [...new Set(expected)].sort(),
  });
  if (error?.code === "40001") return { error: "Facility access changed in another session. Reload before saving." };
  if (error) {
    console.error("Unable to save staff facility access", error);
    return { error: "Unable to save facility access." };
  }

  revalidatePath("/admin/staff-management");
  return { message: "Facility access saved." };
}
