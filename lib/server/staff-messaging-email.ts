import "server-only";

import { setTimeout as wait } from "node:timers/promises";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { verify } from "@/lib/server/staff-messaging-query";
import { ResendSubmissionError, retrieveStaffEmailStatus, submitStaffEmail } from "@/lib/server/staff-messaging-resend";

type ClaimedEmail = Parameters<typeof submitStaffEmail>[1] & {
  lease_id: string;
  can_send: boolean;
  attempts: number;
  first_attempt_at: string;
};

export function staffEmailAvailable() {
  return !!(process.env.RESEND_API_KEY && process.env.CRON_SECRET);
}

export async function processStaffEmail() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { configured: false, processed: 0, checked: 0 };

  const claimed = (verify(await supabaseAdmin.rpc("claim_staff_communication_emails", { batch_size: 7 })) ?? []) as ClaimedEmail[];
  for (const delivery of claimed) {
    // A sender can withdraw a message after this batch was claimed. Recheck its
    // lease immediately before submitting, so cancelled jobs are not delivered.
    const current = verify(await supabaseAdmin.from("communication_email_deliveries")
      .select("id").eq("id", delivery.id).eq("lease_id", delivery.lease_id)
      .eq("submission_status", "processing").maybeSingle());
    if (!current) continue;
    let changes;
    if (!delivery.can_send) {
      changes = delivery.attempts > 1
        ? { submission_status: "unconfirmed", last_error: "Email eligibility changed after a prior submission attempt." }
        : { submission_status: "skipped", last_error: "The account or its email preferences changed before submission." };
    } else {
      try {
        const providerId = await submitStaffEmail(apiKey, delivery);
        changes = { submission_status: "submitted", provider_id: providerId, submitted_at: new Date().toISOString(), last_error: null };
      } catch (error) {
        const retryAt = Date.now() + 15 * 60_000;
        const outcome = error instanceof ResendSubmissionError ? error.outcome : "retry";
        const retry = outcome === "retry" && delivery.attempts < 6 && retryAt - Date.parse(delivery.first_attempt_at) < 23 * 3600_000;
        changes = {
          submission_status: retry ? "pending" : outcome === "failed" ? "failed" : "unconfirmed",
          retry_at: new Date(retryAt).toISOString(),
          last_error: error instanceof ResendSubmissionError ? error.message : "Could not confirm the Resend submission.",
        };
      }
      await wait(550);
    }
    verify(await supabaseAdmin.from("communication_email_deliveries")
      .update({ ...changes, lease_id: null, leased_until: null })
      .eq("id", delivery.id).eq("lease_id", delivery.lease_id));
  }
  const result = await refreshStaffEmailStatus();
  return { configured: true, processed: claimed.length, ...result };
}

export async function refreshStaffEmailStatus(messageId?: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { checked: 0, errors: 0 };
  let query = supabaseAdmin.from("communication_email_deliveries")
    .select("id,provider_id,delivered_at,checked_at,delivery_status")
    .eq("submission_status", "submitted").not("provider_id", "is", null)
    .or("delivery_status.is.null,delivery_status.eq.delivery_delayed");
  if (messageId) {
    query = query.eq("message_id", messageId);
  } else {
    const now = Date.now();
    query = query.gte("submitted_at", new Date(now - 7 * 24 * 3600_000).toISOString())
      .or("checked_at.is.null,checked_at.lt." + new Date(now - 30 * 60_000).toISOString());
  }
  const deliveries = verify(await query.order("checked_at", { ascending: true, nullsFirst: true }).order("id").limit(6)) ?? [];
  let errors = 0;
  for (const delivery of deliveries) {
    const now = new Date().toISOString();
    let providerStatus;
    try {
      providerStatus = await retrieveStaffEmailStatus(apiKey, delivery.provider_id);
    } catch {
      errors++;
    }
    let update = supabaseAdmin.from("communication_email_deliveries")
      .update({
        checked_at: now,
        ...(providerStatus && { delivery_status: providerStatus }),
        ...(providerStatus === "delivered" && !delivery.delivered_at && { delivered_at: now }),
      }).eq("id", delivery.id);
    update = delivery.checked_at ? update.eq("checked_at", delivery.checked_at) : update.is("checked_at", null);
    verify(await update);
    await wait(550);
  }
  return { checked: deliveries.length - errors, errors };
}
