import { supabaseAdmin } from "@/lib/supabase-admin";
import { EMAIL_TYPES, type EmailCopy, type EmailType } from "@/lib/data/pb101-email";
import { verifyPB101Gmail } from "./pb101-gmail";

import { getPB101EmailTemplate } from "./pb101-email-templates";

export function defaultEmailCopy(type: EmailType): EmailCopy {
  const entry = EMAIL_TYPES.find((entry) => entry.type === type)!;
  const copy = getPB101EmailTemplate(entry.day, { firstName: "{{firstName}}" });
  return { subject: copy.subject, body: copy.text };
}

type AutomationState = {
  enabled_at: string | null;
  last_cron_at: string | null;
  last_successful_run_at: string | null;
  worker_error: string | null;
  gmail_checked_at: string | null;
  gmail_verified_at: string | null;
  gmail_error: string | null;
  last_test_at: string | null;
};

type EmailCounts = {
  pending: number;
  due: number;
  overdue: number;
  held: number;
  sent: number;
  failed: number;
  cancelled: number;
  processing: number;
  last_sent_at: string | null;
};

export function isFresh(value: string | null, minutes: number) {
  return Boolean(value && Date.now() - Date.parse(value) < minutes * 60_000);
}

export async function getAutomationState() {
  const { data, error } = await supabaseAdmin.from("pb101_email_automation")
    .select("enabled_at,last_cron_at,last_successful_run_at,worker_error,gmail_checked_at,gmail_verified_at,gmail_error,last_test_at")
    .eq("id", 1).single<AutomationState>();
  if (error) throw new Error("Email automation settings are unavailable.");
  return data;
}

export async function updateAutomation(values: Partial<AutomationState> & {
  enabled_by?: string | null;
  last_test_message_id?: string;
}) {
  const { error } = await supabaseAdmin.from("pb101_email_automation").update(values).eq("id", 1);
  if (error) throw new Error("Unable to save email automation status.");
}

export async function getPB101EmailOverview() {
  const [state, counts, oauth] = await Promise.all([
    getAutomationState(),
    supabaseAdmin.rpc("pb101_email_counts"),
    supabaseAdmin.from("pb101_google_oauth").select("sender_email,updated_at").eq("id", 1).maybeSingle(),
  ]);
  if (counts.error || oauth.error) throw new Error("Email status is unavailable.");
  const nextCron = process.env.CRON_SECRET && isFresh(state.last_cron_at, 35)
    ? new Date((Math.floor(Date.now() / 900_000) + 1) * 900_000).toISOString() : null;
  const connected = Boolean(oauth.data && !state.gmail_error && isFresh(state.gmail_verified_at, 90)
    && Date.parse(state.gmail_verified_at!) >= Date.parse(oauth.data.updated_at));
  return {
    state,
    counts: counts.data as EmailCounts,
    nextCron,
    connected,
    configured: Boolean(oauth.data),
    healthy: Boolean(state.enabled_at && connected && !state.worker_error
      && isFresh(state.last_successful_run_at, 35)),
    sender: oauth.data?.sender_email as string | undefined,
  };
}

export async function checkPB101Gmail(record = true) {
  const checkedAt = new Date().toISOString();
  let token: string;
  try {
    token = await verifyPB101Gmail();
  } catch (error) {
    const detail = error instanceof Error && error.name === "Error"
      ? error.message : "Google did not respond to the Gmail connection check.";
    if (record) await updateAutomation({ gmail_checked_at: checkedAt, gmail_error: detail });
    throw new Error(detail);
  }
  if (record) {
    await updateAutomation({ gmail_checked_at: checkedAt, gmail_verified_at: checkedAt, gmail_error: null });
  }
  return token;
}

export async function getPB101Template(type: EmailType) {
  const { data, error } = await supabaseAdmin.from("pb101_email_templates")
    .select("subject,body").eq("email_type", type).maybeSingle();
  if (error) throw new Error("The email template could not be loaded.");
  return data ?? defaultEmailCopy(type);
}
