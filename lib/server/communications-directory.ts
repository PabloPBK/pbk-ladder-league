import "server-only";

import { isFrontDesk } from "@/lib/data/operations-role";
import { type CommunicationEmployee } from "@/lib/data/staff-communications";
import { readStaffAccessContext, requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

type StaffAccountStatus = {
  id: string;
  name: string | null;
  email: string | null;
  status: "confirmed" | "invited";
  review: string[];
};

async function staffAccountStatus(actor: string, target?: string) {
  const { data, error } = await supabaseAdmin.rpc("staff_communications_account_status", { actor, target: target ?? null });
  return { data: data as StaffAccountStatus[] | null, error };
}

export async function requireCommunicationsOwner() {
  const user = await requireStaffUser();
  const access = await readStaffAccessContext();
  if (!access?.staff || access.suspended || !access.owner || isFrontDesk(user)) {
    throw new Error("COMMUNICATIONS_OWNER_REQUIRED");
  }
  return user;
}

export async function loadCommunicationsDirectory() {
  const owner = await requireCommunicationsOwner();
  const [employees, staff] = await Promise.allSettled([
    supabaseAdmin.from("communication_employees")
      .select("id,staff_user_id,display_name,preferred_email,secondary_email,facilities,position,active,email_notifications")
      .order("display_name").order("id").overrideTypes<CommunicationEmployee[], { merge: false }>(),
    staffAccountStatus(owner.id),
  ]);
  if (employees.status === "rejected" || employees.value.error) throw new Error("COMMUNICATIONS_DIRECTORY_UNAVAILABLE");
  const list = staff.status === "fulfilled" ? staff.value.data ?? [] : [];
  const label = ({ name, email }: StaffAccountStatus) => name && email ? `${name} (${email})` : name ?? email ?? "Staff account";
  return {
    records: employees.value.data ?? [],
    accounts: list.filter(account => account.status === "confirmed" && account.email)
      .map(account => ({ id: account.id, label: label(account) })),
    pendingInvitations: list.filter(account => account.status === "invited").map(account => ({
      id: account.id, label: label(account),
    })),
    profileReviews: list.filter(account => account.status === "confirmed" && account.review.length)
      .map(account => ({ id: account.id, label: label(account), review: account.review })),
    accountsUnavailable: staff.status === "rejected" || !!staff.value.error,
  };
}

export async function isConnectableStaffAccount(ownerId: string, id: string) {
  const { data, error } = await staffAccountStatus(ownerId, id);
  if (error) throw new Error("STAFF_ACCOUNT_LOOKUP_FAILED");
  return data?.some(account => account.status === "confirmed" && !!account.email) ?? false;
}
