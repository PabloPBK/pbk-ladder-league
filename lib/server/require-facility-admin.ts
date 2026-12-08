import "server-only";

import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { permitsStaffOperation, type StaffPermission } from "@/lib/data/staff-module-access";
import { isFrontDesk } from "@/lib/data/operations-role";
import { readStaffAccessContext, requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireFacilityAdmin(module?: "tv" | "open_play", level: Exclude<StaffPermission, "none"> = "view") {
  const user = await requireStaffUser();
  if (isFrontDesk(user)) throw new Error("FACILITY_ADMIN_ACCESS_DENIED");

  const context = await readStaffAccessContext();
  if (context?.managed && module) {
    if (permitsStaffOperation(context.permissions?.[module], level)) return user;
    throw new Error("FACILITY_ADMIN_ACCESS_DENIED");
  }

  const { data, error } = await supabaseAdmin.from("facility_operations_admins")
    .select("user_id").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("FACILITY_ADMIN_ACCESS_DENIED");
  return user;
}

export async function requireFacilityAdminPage(path: string) {
  try {
    return await requireFacilityAdmin(path.startsWith("/admin/tv-manager") ? "tv" : "open_play");
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "AUTH_REQUIRED") redirect("/login?next=" + encodeURIComponent(path));
    if (message === "STAFF_ACCESS_DENIED" || message === "FACILITY_ADMIN_ACCESS_DENIED") notFound();
    throw error;
  }
}

export function facilityAdminApiDenial(error: unknown) {
  if (error instanceof Error && error.message === "FACILITY_ADMIN_ACCESS_DENIED") {
    return NextResponse.json({ error: "Facility administrator access is required." }, { status: 403 });
  }
  return staffApiDenial(error);
}

export async function getFacilityAdminApiDenial() {
  try {
    await requireFacilityAdmin();
    return null;
  } catch (error) {
    return facilityAdminApiDenial(error);
  }
}
