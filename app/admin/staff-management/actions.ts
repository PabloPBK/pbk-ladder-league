"use server";

import { createClient } from "@supabase/supabase-js";
import { isStaffFacility, staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { saveFacilityAssignments } from "./facility-actions";
import { revalidatePath } from "next/cache";
import { readStaffAction, staffLifecycleEnabled, staffSandboxEnabled, type StaffActionResult } from "@/lib/data/staff-lifecycle";
import { OPERATIONS_HUB_ORIGIN } from "@/lib/data/staff-login";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Account = { id: string; email: string; staff: boolean };
function authLink() {
  if (!staffSandboxEnabled()) return new URL("/reset-password", OPERATIONS_HUB_ORIGIN).href;
  const origin = process.env.PBK_STAFF_LIFECYCLE_LINK_ORIGIN ?? (process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined);
  if (!origin) throw new Error("Preview email links are not configured.");
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.origin !== origin || !url.hostname.endsWith(".vercel.app")) {
    throw new Error("Preview email origin is invalid.");
  }
  return new URL("/reset-password", url).href;
}

async function auditEmail(actor: string, email: string, targetId: string | null, action: string) {
  const { error } = await supabaseAdmin.from("staff_account_audit").insert({
    actor_id: actor, target_id: targetId, target_email: email, action,
  });
  if (error) throw error;
}

export async function manageStaffAccount(_previous: StaffActionResult, form: FormData): Promise<StaffActionResult> {
  let actor;
  try {
    actor = await requireStaffManagementOwner();
  } catch {
    return { error: "Owner access is required." };
  }
  if (!staffLifecycleEnabled()) return { error: "Staff account changes are unavailable." };
  const location = form.get("initial_facility");
  if (location && (!staffFacilitiesEnabled() || !isStaffFacility(location))) {
    return { error: "Select an available facility." };
  }
  async function assignNewStaff(id: string, message: string): Promise<StaffActionResult> {
    if (!isStaffFacility(location)) return { message };
    const assignment = new FormData();
    assignment.set("target", id);
    assignment.set("facility", location);
    const result = await saveFacilityAssignments(assignment);
    return "error" in result
      ? { error: message + " Facility assignment needs review. Find this account under All staff before retrying." }
      : { message: message + " " + result.message };
  }
  const input = readStaffAction(form);
  if (!input) return { error: "Choose an action and enter a valid email address." };

  try {
    const { data, error } = await supabaseAdmin.rpc("staff_lifecycle_account", {
      actor: actor.id, requested_email: input.email,
    });
    if (error) throw error;
    const account = data as Account | null;
    if (account?.id === actor.id) return { error: "The owner account is protected." };
    if (input.action === "invite") {
      if (account) return { error: "This email already has an account. Use Grant staff access." };
      const redirectTo = authLink();
      await auditEmail(actor.id, input.email, null, "invite_requested");
      const invitation = await supabaseAdmin.auth.admin.inviteUserByEmail(input.email, { redirectTo });
      if (invitation.error || !invitation.data.user) {
        await auditEmail(actor.id, input.email, null, "invite_failed");
        return { error: "The invitation could not be sent. Check the email setup and try again." };
      }
      const id = invitation.data.user.id;
      await auditEmail(actor.id, input.email, id, "invite_sent");
      const grant = await supabaseAdmin.rpc("apply_staff_lifecycle_action", {
        actor: actor.id, target: id, operation: "grant",
      });
      if (grant.error) return { error: "Invitation sent. Use Grant staff access to finish adding this account." };
      revalidatePath("/admin/staff-management");
      return assignNewStaff(id, "Invitation sent and staff access granted.");
    }

    if (!account) return { error: "This email does not have an account. Use Invite staff member." };
    if (input.action !== "grant" && !account.staff) return { error: "This account does not have staff access." };
    if (input.action === "reset") {
      const redirectTo = authLink();
      const emailClient = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } });
      await auditEmail(actor.id, account.email, account.id, "reset_requested");
      const reset = await emailClient.auth.resetPasswordForEmail(account.email, { redirectTo });
      await auditEmail(actor.id, account.email, account.id, reset.error ? "reset_failed" : "reset_sent");
      revalidatePath("/admin/staff-management");
      return reset.error ? { error: "The password reset could not be sent." } : { message: "Password reset email requested." };
    }

    const applied = await supabaseAdmin.rpc("apply_staff_lifecycle_action", {
      actor: actor.id, target: account.id, operation: input.action,
    });
    if (applied.error) throw applied.error;
    revalidatePath("/admin/staff-management");
    if (input.action === "grant" && !account.staff && applied.data) {
      return assignNewStaff(account.id, "Staff access granted.");
    }
    return { message: applied.data ? {
      grant: "Staff access granted.",
      suspend: "Account suspended.",
      reactivate: "Account reactivated.",
    }[input.action] : "The account is already in the requested state." };
  } catch (error) {
    console.error("Staff account action failed", error);
    return { error: "Unable to complete the action. Check the account and audit history before retrying." };
  }
}
