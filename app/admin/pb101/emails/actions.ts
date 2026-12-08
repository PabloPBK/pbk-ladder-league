"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { checkPB101Gmail } from "@/lib/server/pb101-email-admin";
import { isEmailType, validateEmailCopy } from "@/lib/data/pb101-email";

const PATH = "/admin/pb101/emails";

function done(notice: string, anchor = ""): never {
  revalidatePath("/admin/pb101");
  revalidatePath(PATH);
  redirect(`${PATH}?notice=${notice}${anchor}`);
}

export async function checkGmailAction() {
  await requireStaffUser({ modules: ["pb101"], level: "manage" });
  try {
    await checkPB101Gmail(process.env.VERCEL_ENV === "production");
  } catch {
    done("gmail-error");
  }
  done("gmail-checked");
}

export async function changeAutomationAction(form: FormData) {
  const user = await requireStaffUser({ modules: ["pb101"], level: "manage" });
  if (process.env.VERCEL_ENV !== "production") done("production-only");
  const mode = form.get("mode");
  if (mode !== "enable" && mode !== "disable") done("action-error");
  const enable = mode === "enable";
  if (enable && form.get("confirm") !== "yes") done("approval-required");
  if (enable && !process.env.CRON_SECRET) done("enable-blocked");
  const result = await supabaseAdmin.rpc("pb101_set_email_automation", {
    p_enable: enable, p_staff_id: user.id,
  });
  if (result.error || !result.data) done(enable ? "enable-blocked" : "action-error");
  done(enable ? "enabled" : "disabled");
}

export async function changeQueueAction(form: FormData) {
  await requireStaffUser({ modules: ["pb101"], level: "manage" });
  const id = String(form.get("id") ?? "");
  const mode = form.get("mode");
  if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) done("action-error", "#queue");
  if (mode === "cancel") {
    const result = await supabaseAdmin.from("pb101_email_log").update({
      status: "cancelled", error_message: "Cancelled by staff.", status_changed_at: new Date().toISOString(),
    }).eq("id", id).eq("status", "pending").select("id").maybeSingle();
    if (result.error || !result.data) done("queue-changed", "#queue");
    done("cancelled", "#queue");
  }
  if (mode === "retry") {
    const result = await supabaseAdmin.rpc("pb101_retry_failed_email", { p_email_id: id });
    if (result.error || !result.data) done("queue-changed", "#queue");
    done("queued", "#queue");
  }
  done("action-error", "#queue");
}

export async function saveTemplateAction(_: string | null, form: FormData) {
  const user = await requireStaffUser({ modules: ["pb101"], level: "manage" });
  const type = String(form.get("type") ?? "");
  if (!isEmailType(type)) return "Choose a PB101+ email template.";
  const copy = { subject: String(form.get("subject") ?? ""), body: String(form.get("body") ?? "") };
  try {
    validateEmailCopy(copy);
  } catch (error) {
    return error instanceof Error ? error.message : "Please check the email copy.";
  }
  const { error } = await supabaseAdmin.from("pb101_email_templates").upsert({
    email_type: type, ...copy, updated_by: user.id, updated_at: new Date().toISOString(),
  });
  if (error) return "Unable to save this template.";
  revalidatePath(PATH);
  return "Template saved.";
}
