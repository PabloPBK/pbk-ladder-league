"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { communicationsPath, isEmployeeId } from "@/lib/data/staff-communications";
import { readBoardEmployeeDraft, readDraft, receiptOperations, resolveMessageAudience, staffMessageUrl, type MessageActionResult, type ReceiptOperation } from "@/lib/data/staff-messaging";
import { requireCommunicationsOwner } from "@/lib/server/communications-directory";
import { requireStaffUser } from "@/lib/server/require-auth";
import { readMessagingAccess, readStaffAudience } from "@/lib/server/staff-messaging";
import { refreshStaffEmailStatus, staffEmailAvailable } from "@/lib/server/staff-messaging-email";
import { supabaseAdmin } from "@/lib/supabase-admin";

async function ownerId() {
  try { return (await requireCommunicationsOwner()).id; }
  catch { return null; }
}
const ownerRequired = { error: "Owner access is required." };
const senderRequired = { error: "Staff Communications sending permission is required." };

async function authorizedSender() {
  try {
    const { id } = await requireStaffUser();
    const access = await readMessagingAccess(id);
    return access ? { id, owner: access === "owner" } : null;
  } catch {
    return null;
  }
}

export async function saveMessageDraft(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await authorizedSender();
  if (!actor) return senderRequired;

  const fromBoard = form.get("source") === "employee_board";
  let draft;
  try { draft = fromBoard ? readBoardEmployeeDraft(form) : readDraft(form); }
  catch (error) { return { error: (error as Error).message }; }

  if (fromBoard) {
    if (!staffEmailAvailable()) return { error: "Email notifications are temporarily unavailable." };
    try {
      const recipients = resolveMessageAudience(await readStaffAudience(actor.id), draft);
      if (!recipients.length) return { error: "Select at least one employee before previewing." };
    } catch {
      return { error: "Unable to check the selected employees. Try again." };
    }
  }

  const target = form.get("target");
  const revision = form.get("revision");
  const fields = { ...draft, revision: randomUUID(), updated_at: new Date().toISOString() };
  if (target && (!isEmployeeId(target) || !isEmployeeId(revision))) return { error: "This draft is unavailable." };
  let query = target
    ? supabaseAdmin.from("communication_messages").update(fields)
      .eq("id", target).eq("revision", revision).eq("status", "draft")
    : supabaseAdmin.from("communication_messages").insert({ ...fields, author_id: actor.id });
  if (target && !actor.owner) query = query.eq("author_id", actor.id);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return { error: "Unable to save the draft." };
  if (!data) return { error: "This draft changed. Reload it before saving again." };
  revalidatePath(communicationsPath);
  if (fromBoard || form.get("intent") === "preview") redirect(staffMessageUrl({ tab: "drafts", preview: data.id }));
  redirect(staffMessageUrl({ tab: "drafts", edit: data.id }));
}

export async function deleteMessageDraft(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await authorizedSender();
  if (!actor) return senderRequired;
  const target = form.get("target");
  const revision = form.get("revision");
  if (!isEmployeeId(target) || !isEmployeeId(revision)) return { error: "This draft is unavailable." };
  let query = supabaseAdmin.from("communication_messages").delete()
    .eq("id", target).eq("revision", revision).eq("status", "draft");
  if (!actor.owner) query = query.eq("author_id", actor.id);
  const { data, error } = await query.select("id").maybeSingle();
  if (error || !data) return { error: "Unable to delete the draft. Reload it and try again." };
  revalidatePath(communicationsPath);
  redirect(staffMessageUrl({ tab: "drafts" }));
}

export async function sendMessageDraft(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await authorizedSender();
  if (!actor) return senderRequired;
  const target = form.get("target");
  const revision = form.get("revision");
  const ids = [...new Set(form.getAll("recipient"))];
  if (!isEmployeeId(target) || !isEmployeeId(revision) || !ids.every(isEmployeeId)) {
    return { error: "Preview the draft before sending." };
  }
  if (form.get("confirm_recipients") !== "on") return { error: "Confirm the delivery shown in the preview." };
  const { error } = await supabaseAdmin.rpc("send_staff_communication", {
    actor: actor.id, target, expected_revision: revision, preview_ids: ids, email_available: staffEmailAvailable(),
  });
  if (error?.code === "42501") return senderRequired;
  if (error?.code === "40001") return { error: "The draft or its recipients changed. Reload the preview before sending." };
  if (error?.code === "22023" && error.message === "No message destination selected.") {
    return { error: "Add a recipient or select the Employee Board." };
  }
  if (error?.message === "Response messages require at least one recipient.") {
    return { error: "A message with response choices needs at least one employee recipient." };
  }
  if (error?.message === "Choose acknowledgment employees from the message recipients.") {
    return { error: "Choose at least one acknowledgment employee from the message recipients." };
  }
  if (error?.code === "22023") return { error: "Email is unavailable. Turn off email notifications or try again once email is configured." };
  if (error) return { error: "Unable to confirm the send. Check Sent Messages before retrying." };
  revalidatePath(communicationsPath);
  redirect(staffMessageUrl({ tab: "sent", message: target }));
}

export async function editSentMessage(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await authorizedSender();
  if (!actor) return senderRequired;
  const target = form.get("target");
  const revision = form.get("revision");
  if (!isEmployeeId(target) || !isEmployeeId(revision)) return { error: "This message is unavailable." };
  let fields;
  try { fields = readDraft(form); }
  catch (error) { return { error: (error as Error).message }; }
  const update = {
    actor: actor.id, target, expected_revision: revision,
    new_subject: fields.subject, new_body: fields.body, new_url: fields.url, new_priority: fields.priority,
  };
  const { error } = fields.acknowledgment_mode
    ? await supabaseAdmin.rpc("edit_staff_sent_message_with_acknowledgments", {
      ...update, new_acknowledgment_mode: fields.acknowledgment_mode, new_acknowledgment_employees: fields.acknowledgment_employees,
    })
    : await supabaseAdmin.rpc("edit_staff_sent_message", update);
  if (error?.code === "22023") return { error: "Select at least one employee from the original recipients." };
  if (error?.code === "40001") return { error: "This message changed. Reload before editing again." };
  if (error?.code === "23514") return { error: "For board posts, use up to 120 characters for the subject and 1,200 for the message." };
  if (error) return { error: "Unable to edit this message." };
  revalidatePath(communicationsPath);
  redirect(staffMessageUrl({ tab: "sent", message: target }));
}

export async function deleteSentMessage(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await authorizedSender();
  if (!actor) return senderRequired;
  const target = form.get("target");
  const revision = form.get("revision");
  if (!isEmployeeId(target) || !isEmployeeId(revision)) return { error: "This message is unavailable." };
  const { error } = await supabaseAdmin.rpc("delete_staff_sent_message", {
    actor: actor.id, target, expected_revision: revision,
  });
  if (error?.code === "40001") return { error: "This message changed. Reload it before deleting." };
  if (error?.code === "42501") return { error: "This message is unavailable or you do not have permission to delete it." };
  if (error) return { error: "Unable to delete this message. Try again." };
  revalidatePath(communicationsPath);
  redirect(staffMessageUrl({ tab: form.get("return_to") === "archive" ? "archive" : "sent" }));
}

export async function updateMessageReceipt(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  let actor;
  try { actor = await requireStaffUser(); }
  catch { return { error: "Staff sign-in is required." }; }
  const target = form.get("target");
  const operation = form.get("operation") as ReceiptOperation;
  if (!isEmployeeId(target) || !receiptOperations.includes(operation)) return { error: "This message is unavailable." };
  const { data, error } = await supabaseAdmin.rpc("update_staff_communication_receipt", { actor: actor.id, target, operation });
  if (error || (!data && operation !== "open")) return { error: "Unable to update this message." };
  if (data) revalidatePath(communicationsPath);
  if (operation === "archive") redirect(staffMessageUrl());
  if (operation === "restore") redirect(staffMessageUrl({ message: target }));
  return operation === "acknowledge" ? { message: "Message acknowledged." } : {};
}

export async function respondToMessage(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  let actor;
  try { actor = await requireStaffUser(); }
  catch { return { error: "Staff sign-in is required." }; }
  const target = form.get("target");
  const choice = form.get("choice");
  if (!isEmployeeId(target) || typeof choice !== "string" || !["1", "2", "3"].includes(choice)) {
    return { error: "Select one of the available responses." };
  }
  const { data, error } = await supabaseAdmin.rpc("respond_staff_communication", { actor: actor.id, target, choice: Number(choice) });
  if (error || !data) return { error: "Unable to save your response. The message may be closed or unavailable." };
  revalidatePath(communicationsPath);
  return { message: "Response saved." };
}

export async function remindMessageRecipients(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  const actor = await ownerId();
  if (!actor) return ownerRequired;
  const target = form.get("target");
  if (!isEmployeeId(target)) return { error: "This message is unavailable." };
  const { data, error } = await supabaseAdmin.rpc("remind_staff_communication", {
    actor, target, use_email: staffEmailAvailable() && form.get("reminder_email") === "on",
  });
  if (error) return { error: "Unable to queue reminders for this message." };
  revalidatePath(communicationsPath);
  const count = Number(data);
  return { message: count ? `Reminded ${count} ${count === 1 ? "recipient" : "recipients"}.` : "No recipients need another reminder today." };
}

export async function updateSentArchive(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  if (!await ownerId()) return ownerRequired;
  const target = form.get("target");
  const action = form.get("archive");
  if (!isEmployeeId(target) || (action !== "archive" && action !== "restore")) return { error: "This message is unavailable." };
  const { error, data } = await supabaseAdmin.from("communication_messages")
    .update({ archived_at: action === "archive" ? new Date().toISOString() : null })
    .eq("id", target).eq("status", "sent").select("id").maybeSingle();
  if (error || !data) return { error: "Unable to move this message." };
  revalidatePath(communicationsPath);
  redirect(staffMessageUrl({ tab: action === "archive" ? "archive" : "sent" }));
}

export async function updateProviderStatuses(_previous: MessageActionResult, form: FormData): Promise<MessageActionResult> {
  if (!await ownerId()) return ownerRequired;
  const target = form.get("target");
  if (!isEmployeeId(target) || !staffEmailAvailable()) return { error: "Email status lookup is unavailable." };
  try {
    const result = await refreshStaffEmailStatus(target);
    revalidatePath(communicationsPath);
    if (result.errors) return { error: "Some statuses could not be retrieved from Resend. Check the API key’s permissions." };
    return { message: result.checked ? "Email statuses refreshed." : "No pending delivery statuses to refresh." };
  } catch {
    return { error: "Unable to refresh email statuses." };
  }
}
