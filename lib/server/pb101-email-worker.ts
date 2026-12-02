import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  checkPB101Gmail, getAutomationState, getPB101Template, isFresh, updateAutomation,
} from "./pb101-email-admin";
import { isEmailType, pacificDate, personalizeEmail } from "@/lib/data/pb101-email";
import { PB101GmailError, sendPB101Email } from "./pb101-gmail";

const MAX_PER_RUN = 10;
const MAX_ATTEMPTS = 3;
const CLAIM_TIMEOUT_MS = 5 * 60_000;

export async function processPB101EmailQueue() {
  const now = new Date();
  const startedAt = now.toISOString();
  const result = { enabled: false, checked: 0, sent: 0, cancelled: 0, failed: 0, retried: 0 };

  await updateAutomation({ last_cron_at: startedAt });
  try {
    const state = await getAutomationState();
    const enabledAt = state.enabled_at;
    result.enabled = Boolean(enabledAt);
    if (!enabledAt) {
      if (!isFresh(state.gmail_checked_at, 60)) await checkPB101Gmail().catch(() => undefined);
      await updateAutomation({ last_successful_run_at: new Date().toISOString(), worker_error: null });
      return result;
    }

    const today = pacificDate(now);
    const { error: recoveryError } = await supabaseAdmin.from("pb101_email_log")
      .update({
        status: "failed", retry_safe: false, status_changed_at: startedAt,
        error_message: "Worker stopped before recording the result. Check Gmail Sent before taking further action.",
      })
      .eq("status", "processing")
      .or(`claimed_at.is.null,claimed_at.lt.${new Date(now.getTime() - CLAIM_TIMEOUT_MS).toISOString()}`);
    if (recoveryError) throw new Error("Unable to check for interrupted email attempts.");

    const accessToken = await checkPB101Gmail();
    const { data: pending, error } = await supabaseAdmin.from("pb101_email_log")
      .select("id,scheduled_at")
      .eq("status", "pending")
      .gte("created_at", enabledAt)
      .lte("scheduled_at", startedAt)
      .or(`retry_at.is.null,retry_at.lte.${startedAt}`)
      .order("scheduled_at").order("id").limit(MAX_PER_RUN);
    if (error) throw new Error("Unable to load the PB101+ email queue.");

    for (const item of pending ?? []) {
      result.checked++;
      if (pacificDate(new Date(item.scheduled_at)) < today) {
        const stale = await supabaseAdmin.from("pb101_email_log")
          .update({
            status: "cancelled", status_changed_at: new Date().toISOString(),
            error_message: "Scheduled date has passed; historical email skipped.",
          })
          .eq("id", item.id).eq("status", "pending").select("id");
        if (stale.error) throw new Error("Unable to mark a past email as skipped.");
        result.cancelled += stale.data.length;
        continue;
      }

      const { data: claimed, error: claimError } = await supabaseAdmin.rpc("claim_pb101_email", { p_email_id: item.id });
      if (claimError) throw new Error("Unable to claim a due email.");
      const message = claimed?.[0];
      if (!message) continue;

      const finish = async (values: Record<string, unknown>) => {
        const update = await supabaseAdmin.from("pb101_email_log")
          .update({ ...values, status_changed_at: new Date().toISOString() })
          .eq("id", item.id).eq("status", "processing").select("id");
        if (update.error) throw new Error("Unable to save the email attempt. Check Gmail Sent before retrying.");
        return update.data.length === 1;
      };

      let submitted = false;
      let providerId: string | undefined;
      try {
        if (!isEmailType(message.email_type)) {
          if (await finish({ status: "cancelled", error_message: "Unknown email template." })) result.cancelled++;
          continue;
        }

        const guestResult = await supabaseAdmin.from("pb101_guests")
          .select("first_name,trial_end_date").eq("id", message.guest_id).maybeSingle();
        if (guestResult.error) throw new Error("Unable to read guest personalization.");
        if (!guestResult.data) {
          if (await finish({ status: "cancelled", error_message: "Guest record unavailable." })) result.cancelled++;
          continue;
        }

        const source = await getPB101Template(message.email_type);
        const copy = personalizeEmail(source, guestResult.data.first_name, guestResult.data.trial_end_date ?? "");
        const reservation = await supabaseAdmin.rpc("pb101_reserve_email_submission", { p_email_id: item.id });
        if (reservation.error) throw new Error("Unable to check the final delivery conditions.");
        if (!reservation.data) {
          if (await finish({ status: "cancelled", error_message: "The guest or message is no longer eligible for sending." })) {
            result.cancelled++;
          }
          continue;
        }

        submitted = true;
        providerId = await sendPB101Email({
          to: message.recipient_email, subject: copy.subject, text: copy.body, deliveryId: item.id,
        }, accessToken);

        const saved = await finish({
          status: "sent", subject: copy.subject, sent_at: new Date().toISOString(),
          provider_message_id: providerId, error_message: null, retry_at: null,
        });
        if (!saved) throw new Error("Gmail accepted a message whose queue status changed.");
        result.sent++;
      } catch (error) {
        if (providerId) throw error;
        const safe = !submitted || (error instanceof PB101GmailError && error.safeToRetry);
        const nextAttempt = new Date(Date.now() + 15 * 60_000);
        const retry = safe && message.attempt_count < MAX_ATTEMPTS && pacificDate(nextAttempt) === today;
        const detail = error instanceof Error ? error.message : "Unknown email processing error.";
        const saved = await finish({
          status: retry ? "pending" : "failed", retry_at: retry ? nextAttempt.toISOString() : null,
          retry_safe: safe && !retry, error_message: detail,
        });
        if (saved) {
          if (retry) result.retried++;
          else result.failed++;
        }
      }
    }
    await updateAutomation({ last_successful_run_at: new Date().toISOString(), worker_error: null });
    return result;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown worker error.";
    await updateAutomation({ worker_error: detail });
    throw new Error(detail);
  }
}
