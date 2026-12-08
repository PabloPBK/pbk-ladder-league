import "server-only";

import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { buildStaffDirectory } from "@/lib/data/staff-directory";
import { isFrontDesk } from "@/lib/data/operations-role";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireStaffManagementOwner() {
  const user = await requireStaffUser();
  const ownerId = process.env.PBK_STAFF_MANAGEMENT_OWNER_ID;
  if (!ownerId || user.id !== ownerId || isFrontDesk(user)) throw new Error("STAFF_MANAGEMENT_ACCESS_DENIED");
  return user;
}

export async function listStaffDirectory() {
  const owner = await requireStaffManagementOwner();
  const [staff, facilityAdmins, revenueAdmins] = await Promise.all([
    supabaseAdmin.from("staff_users").select("user_id, created_at").order("user_id"),
    supabaseAdmin.from("facility_operations_admins").select("user_id"),
    supabaseAdmin.from("league_revenue_admins").select("user_id"),
  ]);
  if (staff.error) throw staff.error;
  if (facilityAdmins.error) throw facilityAdmins.error;
  if (revenueAdmins.error) throw revenueAdmins.error;
  const members = staff.data ?? [];
  const suspended = staffLifecycleEnabled() ? await supabaseAdmin.from("staff_account_suspensions").select("user_id") : null;
  if (suspended?.error) throw suspended.error;
  const suspendedIds = new Set((suspended?.data ?? []).map(({ user_id }) => user_id));
  const matchedAccounts = await Promise.all(members.map(async ({ user_id }) => {
    const { data, error } = await supabaseAdmin.auth.admin.getUserById(user_id);
    if (error && error.status !== 404 && error.code !== "user_not_found") throw error;
    return data?.user ?? null;
  }));
  return buildStaffDirectory(
    matchedAccounts.filter((account) => account !== null), members,
    new Set((facilityAdmins.data ?? []).map(({ user_id }) => user_id)),
    new Set((revenueAdmins.data ?? []).map(({ user_id }) => user_id)),
    owner.id, Date.now(), suspendedIds,
  );
}
