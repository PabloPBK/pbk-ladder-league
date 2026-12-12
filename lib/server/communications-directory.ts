import "server-only";

import { isFrontDesk } from "@/lib/data/operations-role";
import { type CommunicationEmployee } from "@/lib/data/staff-communications";
import { readStaffAccessContext, requireStaffUser } from "@/lib/server/require-auth";
import { listStaffDirectory } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireCommunicationsOwner() {
  const user = await requireStaffUser();
  const access = await readStaffAccessContext();
  if (!access?.staff || access.suspended || !access.owner || isFrontDesk(user)) {
    throw new Error("COMMUNICATIONS_OWNER_REQUIRED");
  }
  return user;
}

export async function loadCommunicationsDirectory() {
  await requireCommunicationsOwner();
  const [employees, staff] = await Promise.allSettled([
    supabaseAdmin.from("communication_employees")
      .select("id,staff_user_id,display_name,preferred_email,facilities,position,active,email_notifications")
      .order("display_name").order("id").overrideTypes<CommunicationEmployee[], { merge: false }>(),
    listStaffDirectory(),
  ]);
  if (employees.status === "rejected" || employees.value.error) throw new Error("COMMUNICATIONS_DIRECTORY_UNAVAILABLE");
  return {
    records: employees.value.data ?? [],
    accounts: staff.status === "fulfilled" ? staff.value
      .filter(account => account.email && account.status !== "Suspended" && account.status !== "Account unavailable")
      .map(({ id, name, email }) => ({ id, label: name && name !== email ? `${name} (${email})` : email })) : [],
    accountsUnavailable: staff.status === "rejected",
  };
}

export async function isConnectableStaffAccount(id: string) {
  const [staff, suspended, account] = await Promise.all([
    supabaseAdmin.from("staff_users").select("user_id").eq("user_id", id).maybeSingle(),
    supabaseAdmin.from("staff_account_suspensions").select("user_id").eq("user_id", id).maybeSingle(),
    supabaseAdmin.auth.admin.getUserById(id),
  ]);
  if (staff.error || suspended.error || (account.error && account.error.status !== 404 &&
      account.error.code !== "user_not_found")) throw new Error("STAFF_ACCOUNT_LOOKUP_FAILED");
  const user = account.data?.user;
  return !!(staff.data && !suspended.data && user?.email &&
    !(user.banned_until && Date.parse(user.banned_until) > Date.now()));
}
