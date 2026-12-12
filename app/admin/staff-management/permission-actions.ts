"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data/league-listings";
import { staffLifecycleEnabled, type StaffActionResult } from "@/lib/data/staff-lifecycle";
import { isAssignedStaffRole, isStaffPermission, staffModules, type StaffPermissionOverrides } from "@/lib/data/staff-module-access";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function saveStaffModulePermissions(_previous: StaffActionResult, form: FormData): Promise<StaffActionResult> {
  let actor;
  try {
    actor = await requireStaffManagementOwner();
  } catch {
    return { error: "Owner access is required." };
  }
  if (!staffLifecycleEnabled()) return { error: "Permission changes are unavailable." };
  const target = form.get("target");
  const role = form.get("role");
  const revision = form.get("revision");
  if (typeof target !== "string" || !isUuid(target) || !isAssignedStaffRole(role) ||
      (revision !== "" && (typeof revision !== "string" || !isUuid(revision)))) {
    return { error: "Choose a staff account and a valid role." };
  }
  if (target === actor.id) return { error: "Owner permissions are protected." };

  const overrides: StaffPermissionOverrides = {};
  for (const { id } of staffModules) {
    const value = form.get(id);
    if (value === null || value === "") continue;
    if (!isStaffPermission(value) || (id === "communications" && value !== "none" && value !== "manage")) {
      return { error: "Choose a valid access level for every module." };
    }
    overrides[id] = value;
  }

  const { error } = await supabaseAdmin.rpc("save_staff_module_profile", {
    actor: actor.id, target, new_role: role, new_overrides: overrides, expected_revision: revision || null,
  });
  if (error) {
    if (error.code === "40001") return { error: "Permissions changed in another session. Reload before saving." };
    console.error("Unable to save staff module permissions", error);
    return { error: "Unable to save staff permissions." };
  }
  revalidatePath("/admin/staff-management");
  return { message: "Role and module permissions saved." };
}
