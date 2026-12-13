"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data/league-listings";
import { communicationsPath } from "@/lib/data/staff-communications";
import { isStaffFacility, staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { staffLifecycleEnabled, type StaffActionResult } from "@/lib/data/staff-lifecycle";
import { isAssignedStaffRole } from "@/lib/data/staff-module-access";
import { isStaffPositionChoice, normalizedStaffPosition } from "@/lib/data/staff-positions";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function editStaffMember(_previous: StaffActionResult, form: FormData): Promise<StaffActionResult> {
  let actor;
  try {
    actor = await requireStaffManagementOwner();
  } catch {
    return { error: "Owner access is required." };
  }
  if (!staffLifecycleEnabled()) return { error: "Staff account changes are unavailable." };

  const target = form.get("target");
  const firstName = form.get("first_name");
  const lastName = form.get("last_name");
  const position = form.get("job_position");
  if (typeof target !== "string" || !isUuid(target) || typeof firstName !== "string" ||
      !firstName.trim() || typeof lastName !== "string" || typeof position !== "string" ||
      [firstName.trim(), lastName.trim()].filter(Boolean).join(" ").length > 150 || position.trim().length > 150) {
    return { error: "Enter a first name and keep the full name and job position within 150 characters each." };
  }

  const role = form.get("role") || null;
  const revision = form.get("revision") || null;
  const editFacilities = form.has("edit_facilities");
  const facilities = form.getAll("facility");
  const expectedFacilities = form.getAll("previous_facility");
  if (target === actor.id && (role || editFacilities)) return { error: "Owner access is protected." };
  if ((role !== null && !isAssignedStaffRole(role)) ||
      (revision !== null && (typeof revision !== "string" || !isUuid(revision))) ||
      (editFacilities && (!staffFacilitiesEnabled() || !facilities.every(isStaffFacility) ||
        !expectedFacilities.every(isStaffFacility)))) {
    return { error: "Choose a valid system role and facilities." };
  }

  const jobPosition = normalizedStaffPosition(position);
  if (!isStaffPositionChoice(jobPosition)) {
    const [staff, employee] = await Promise.all([
      supabaseAdmin.from("staff_users").select("job_position").eq("user_id", target).maybeSingle(),
      supabaseAdmin.from("communication_employees").select("position").eq("staff_user_id", target).maybeSingle(),
    ]);
    if (staff.error || employee.error) return { error: "Unable to verify the current position. Try again." };
    const current = employee.data?.position ?? staff.data?.job_position ?? "";
    if (normalizedStaffPosition(current) !== jobPosition) return { error: "Choose a position from the list." };
  }

  const { error } = await supabaseAdmin.rpc("edit_staff_member", {
    actor: actor.id,
    target,
    new_first_name: firstName.trim(),
    new_last_name: lastName.trim(),
    new_position: jobPosition,
    new_role: role,
    expected_revision: revision,
    new_facilities: editFacilities ? [...new Set(facilities)].sort() : null,
    expected_facilities: editFacilities ? [...new Set(expectedFacilities)].sort() : null,
  });
  if (error?.code === "40001") return { error: "Staff access changed in another session. Reload before saving." };
  if (error?.code === "42501") return { error: "You do not have permission to save these changes." };
  if (error) {
    console.error("Unable to edit staff member", error.code);
    return { error: "Unable to confirm the save. Reload the staff card before trying again." };
  }

  revalidatePath("/admin/staff-management");
  revalidatePath(communicationsPath);
  return { message: "Staff member saved." };
}
