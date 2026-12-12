"use server";
import { revalidatePath } from "next/cache";
import { requireStaffUser, readStaffAccessContext } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizePreferredEmail } from "@/lib/data/staff-communications";

export async function addEmployee(form: FormData) {
  const user = await requireStaffUser();
  const context = await readStaffAccessContext();
  if (!context?.staff || context.suspended || !context.owner) throw new Error("Management access required.");
  const display_name = String(form.get("display_name") ?? "").trim();
  const preferred_email = normalizePreferredEmail(form.get("preferred_email"));
  const facilities = [...new Set(form.getAll("facilities").map(String))];
  const position = String(form.get("position") ?? "").trim();
  if (!display_name || display_name.length > 150 || !preferred_email || !facilities.length || facilities.some(f => !["lynnwood","poulsbo"].includes(f)) || position.length > 150) throw new Error("Invalid employee details.");
  const { error } = await supabaseAdmin.from("communication_employees").insert({display_name, preferred_email, facilities, position, email_notifications: form.get("email_notifications") === "on", created_by: user.id});
  if (error) throw new Error("Unable to save employee. Check whether the email already exists.");
  revalidatePath("/admin/staff-communications");
}
