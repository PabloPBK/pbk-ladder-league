"use server";

import { revalidatePath } from "next/cache";
import {
  communicationsPath, isEmployeeId, readEmployeeProfile, type EmployeeActionResult,
} from "@/lib/data/staff-communications";
import { isStaffPositionChoice, normalizedStaffPosition } from "@/lib/data/staff-positions";
import { isConnectableStaffAccount, requireCommunicationsOwner } from "@/lib/server/communications-directory";
import { supabaseAdmin } from "@/lib/supabase-admin";

async function save(
  operation: (ownerId: string) => Promise<EmployeeActionResult>,
): Promise<EmployeeActionResult> {
  let owner;
  try { owner = await requireCommunicationsOwner(); }
  catch { return { error: "Owner access is required to manage employees." }; }
  try {
    const result = await operation(owner.id);
    if (result.message) revalidatePath(communicationsPath);
    return result;
  } catch {
    return { error: "Unable to save this employee. Please try again." };
  }
}

function databaseResult(error: { code: string; message: string; details: string } | null, message: string): EmployeeActionResult {
  if (!error) return { message };
  if (error.code === "23505") {
    return { error: /staff_user_id/.test(error.message + error.details)
      ? "That staff login is already connected to another employee."
      : "An employee with that preferred email already exists." };
  }
  if (error.code === "23503") return { error: "That staff login is no longer available." };
  return { error: "Unable to save this employee. Please try again." };
}

export async function addEmployee(_state: EmployeeActionResult, form: FormData): Promise<EmployeeActionResult> {
  return save(async ownerId => {
    const profile = readEmployeeProfile(form);
    if (!profile) return { error: "Enter a valid name and email, choose a facility, and use a different address for the secondary email." };
    if (!isStaffPositionChoice(profile.position)) return { error: "Choose a position from the list." };
    const account = form.get("staff_user_id") || null;
    if (account !== null && (!isEmployeeId(account) || !await isConnectableStaffAccount(ownerId, account))) {
      return { error: "Choose a confirmed individual staff login." };
    }
    const { error } = await supabaseAdmin.from("communication_employees")
      .insert({ ...profile, staff_user_id: account, created_by: ownerId });
    return databaseResult(error, "Employee added.");
  });
}

export async function editEmployee(_state: EmployeeActionResult, form: FormData): Promise<EmployeeActionResult> {
  return save(async () => {
    const id = form.get("id");
    const profile = readEmployeeProfile(form);
    if (!isEmployeeId(id) || !profile) return { error: "Enter a valid name and email, choose a facility, and use a different address for the secondary email." };
    if (!isStaffPositionChoice(profile.position)) {
      const { data, error } = await supabaseAdmin.from("communication_employees").select("position").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data || normalizedStaffPosition(data.position) !== profile.position) return { error: "Choose a position from the list." };
    }
    const { data, error } = await supabaseAdmin.from("communication_employees")
      .update(profile).eq("id", id).select("id").maybeSingle();
    return !error && !data ? { error: "Employee not found." } : databaseResult(error, "Employee updated.");
  });
}

export async function setEmployeeActive(_state: EmployeeActionResult, form: FormData): Promise<EmployeeActionResult> {
  return save(async () => {
    const id = form.get("id");
    const active = form.get("active");
    if (!isEmployeeId(id) || (active !== "true" && active !== "false")) return { error: "Choose a valid employee and status." };
    const { data, error } = await supabaseAdmin.from("communication_employees")
      .update({ active: active === "true" }).eq("id", id).select("id").maybeSingle();
    return !error && !data ? { error: "Employee not found." }
      : databaseResult(error, active === "true" ? "Employee activated." : "Employee deactivated.");
  });
}

export async function connectEmployeeAccount(_state: EmployeeActionResult, form: FormData): Promise<EmployeeActionResult> {
  return save(async ownerId => {
    const id = form.get("id");
    const account = form.get("staff_user_id");
    const previous = form.get("current_staff_user_id") || null;
    if (!isEmployeeId(id) || (previous !== null && !isEmployeeId(previous)) ||
        !isEmployeeId(account) || !await isConnectableStaffAccount(ownerId, account)) {
      return { error: "Choose a confirmed individual staff login." };
    }
    const update = supabaseAdmin.from("communication_employees").update({ staff_user_id: account }).eq("id", id);
    const { data, error } = await (previous === null ? update.is("staff_user_id", null) : update.eq("staff_user_id", previous))
      .select("id").maybeSingle();
    return !error && !data ? { error: "This employee changed. Reload the directory before connecting an account." }
      : databaseResult(error, "Staff login connected.");
  });
}
