"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data/league-listings";
import { isStaffFacility, staffFacilities, staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

export type FacilityAssignmentResult = { error: string } | { message: string; facilities: StaffFacility[] };

export async function saveFacilityAssignments(form: FormData): Promise<FacilityAssignmentResult> {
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

  const requested = [...new Set(next)].sort();
  const { error } = await supabaseAdmin.rpc("save_staff_facilities", {
    actor: owner.id, target,
    new_facilities: requested,
    expected_facilities: [...new Set(expected)].sort(),
  });
  if (error?.code === "40001") return { error: "Facility access changed in another session. Reload before saving." };
  if (error) {
    console.error("Unable to save staff facility access", error);
    return { error: "Unable to save facility access." };
  }

  const { data: persisted, error: readError } = await supabaseAdmin
    .from("staff_facility_assignments")
    .select("facility_code")
    .eq("user_id", target)
    .order("facility_code");
  const facilities = persisted?.map(({ facility_code }) => facility_code);
  if (readError || !facilities || !facilities.every(isStaffFacility) ||
      facilities.length !== requested.length || facilities.some((code, index) => code !== requested[index])) {
    if (readError) console.error("Unable to verify saved staff facility access", readError);
    return { error: "Saved facility access could not be verified. Reload before saving again." };
  }

  revalidatePath("/admin/staff-management");
  const labels = staffFacilities.filter(({ code }) => facilities.includes(code)).map(({ label }) => label);
  return {
    message: labels.length ? `Facility access saved for ${labels.join(" and ")}.` : "Facility access saved. No facilities assigned.",
    facilities,
  };
}
