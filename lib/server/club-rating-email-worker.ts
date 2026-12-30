import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { currentRenewalText, ratingEmailAddress } from "@/lib/data/club-rating-email";
import { pacificDate } from "@/lib/data/pb101-email";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { staffSandboxEnabled } from "@/lib/data/staff-lifecycle";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { RatingEmailSubmissionError, retrieveRatingEmail, submitRatingEmail } from "./club-rating-resend";
import { clubRatingStaffEmail } from "./podplay-removal-email";
import { verify } from "./staff-messaging-query";

const ledger = "club_rating_email_deliveries";
type Source = "notification" | "announcement" | "podplay" | "test" | "renewal_reminder";
type Attempt = {
  id: string; club: StaffFacility; source: Source; source_id: string; player_id: string | null;
  recipient_email: string; subject: string; message_body: string; staff_notice: boolean; notification_type: string;
};
const clubs: StaffFacility[] = ["lynnwood", "poulsbo"];
const renewalTypes = new Set(["initial_qualification", "optional_improvement", "mandatory_renewal", "historical_transition", "renewal_extended"]);

export function ratingDatabase(club: StaffFacility) {
  return supabaseAdmin.schema(club === "poulsbo" ? "pbk_poulsbo_rating" : "public");
}

export async function ratingEmailCutover() {
  if (staffSandboxEnabled() || !process.env.RESEND_API_KEY) return null;
  return (verify(await supabaseAdmin.from("club_rating_email_cutover")
    .select("enabled_after").single()) as { enabled_after: string | null } | null)?.enabled_after ?? null;
}

export async function stageRatingEmails(club: StaffFacility, source: "notification" | "announcement", renewals: boolean, cutoff: string) {
  const db = ratingDatabase(club);
  let query = db.from(source === "notification" ? "club_rating_notifications" : "club_rating_announcement_emails")
    .select("id").eq("delivery_status", "pending").gte("created_at", cutoff);
  if (source === "announcement") query = query.eq("campaign_key", "historical_launch_2026_11");
  if (renewals) query = query.eq("automatic_renewal_delivery", true);
  const items = verify(await query.order("created_at").order("id").limit(source === "announcement" ? 10 : 12)) ?? [];
  let staged = 0;
  for (const { id } of items) {
    if (verify(await supabaseAdmin.rpc("stage_club_rating_resend", {
      p_club: club, p_source: source, p_id: id, p_renewals_only: renewals,
    }))) staged++;
  }
  return { checked: items.length, staged };
}

export async function queueRatingEmail(input: Omit<Attempt, "id">) {
  return verify(await supabaseAdmin.from(ledger).insert(input).select("id").single())?.id as string;
}

async function sendClaimed(key: string, attempt: Attempt) {
  const { id, club, player_id, staff_notice, source } = attempt;
  let outcome: "sent" | "failed" | "cancelled" | "suppressed" | "unconfirmed" = "sent";
  let providerId: string | null = null;
  let reason: string | null = null;
  try {
    // Poulsbo session completion uses a placeholder for internal rating notices.
    if (club === "poulsbo" && staff_notice && source === "notification"
      && attempt.recipient_email === "club-rating-staff@example.invalid") {
      verify(await supabaseAdmin.from(ledger).update({ recipient_email: clubRatingStaffEmail })
        .eq("id", id).eq("status", "sending"));
      attempt.recipient_email = clubRatingStaffEmail;
    }
    const recipient = ratingEmailAddress(attempt.recipient_email);
    if (!recipient) {
      outcome = "failed";
      reason = "The recipient email address is invalid.";
    } else if (!staff_notice && source !== "test") {
      if (!player_id) throw new Error("Player notification has no player profile.");
      const player = verify(await ratingDatabase(club).from("club_rating_players")
        .select("email_opted_out,email,period_deadline,rating_status").eq("id", player_id).single());
      if (player?.email_opted_out || ratingEmailAddress(player?.email) !== ratingEmailAddress(attempt.recipient_email)) {
        outcome = "cancelled";
        reason = player?.email_opted_out ? "Player opted out of Club Rating email." : "The player's email address has changed.";
      } else {
        const blocked = verify(await supabaseAdmin.from(ledger).select("id").eq("club", club).eq("player_id", player_id)
          .in("status", ["suppressed", "complained"]).limit(1));
        if (blocked?.length) {
          outcome = "suppressed";
          reason = "Previous suppression or spam complaint blocks delivery.";
        } else if (source === "renewal_reminder") {
          const deadline = player?.period_deadline;
          const reminderKey = deadline && createHash("md5").update(player_id + "/" + deadline).digest("hex");
          if (player?.rating_status !== "qualified" || !deadline || deadline < pacificDate(new Date())
            || reminderKey !== attempt.source_id.replaceAll("-", "")) {
            outcome = "cancelled";
            reason = "The renewal deadline has passed or changed.";
          }
        } else if (renewalTypes.has(attempt.notification_type)) {
          if (player?.period_deadline) attempt.message_body = currentRenewalText(attempt.message_body, player.period_deadline);
          else {
            outcome = "cancelled";
            reason = "The player's renewal deadline is unavailable.";
          }
        }
      }
    }
    if (outcome === "sent") providerId = await submitRatingEmail(key, attempt);
  } catch (error) {
    outcome = error instanceof RatingEmailSubmissionError ? error.status : "failed";
    reason = error instanceof RatingEmailSubmissionError ? error.message : "Unable to verify delivery eligibility.";
  }

  verify(await supabaseAdmin.rpc("finish_club_rating_resend", {
    p_id: id, p_status: outcome, p_provider_id: providerId, p_reason: reason,
  }));
  return outcome;
}

export async function processRatingDeliveries(options: { cutoff: string | null; club?: StaffFacility; id?: string; limit?: number; stopAt?: number }) {
  const key = process.env.RESEND_API_KEY;
  if (!key || staffSandboxEnabled()) return { checked: 0, sent: 0, failed: 0, skipped: 0 };
  let pending = supabaseAdmin.from(ledger).select("id").eq("status", "pending");
  if (!options.cutoff) pending = pending.eq("source", "test");
  if (options.club) pending = pending.eq("club", options.club);
  if (options.id) pending = pending.eq("id", options.id);
  const items = verify(await pending.order("created_at").order("id").limit(options.limit ?? 7)) ?? [];
  const result = { checked: items.length, sent: 0, failed: 0, skipped: 0 };
  for (const { id } of items) {
    if (options.stopAt && Date.now() >= options.stopAt) break;
    const attempt = verify(await supabaseAdmin.from(ledger)
      .update({ status: "sending", claimed_at: new Date().toISOString() }).eq("id", id).eq("status", "pending")
      .select("id,club,source,source_id,player_id,recipient_email,subject,message_body,staff_notice,notification_type").maybeSingle());
    if (!attempt) { result.skipped++; continue; }
    const status = await sendClaimed(key, attempt as Attempt);
    if (status === "sent") result.sent++;
    else if (status === "cancelled") result.skipped++;
    else result.failed++;
    await wait(550);
  }
  return result;
}

async function refreshRatingStatuses() {
  const key = process.env.RESEND_API_KEY;
  if (!key) return 0;
  const checkedBefore = new Date(Date.now() - 30 * 60_000).toISOString();
  const recent = new Date(Date.now() - 14 * 86400_000).toISOString();
  const rows = verify(await supabaseAdmin.from(ledger).select("id,provider_id,status")
    .in("status", ["sent", "delayed", "delivered"]).not("provider_id", "is", null).gte("sent_at", recent)
    .or("checked_at.is.null,checked_at.lt." + checkedBefore)
    .order("checked_at", { ascending: true, nullsFirst: true }).order("id").limit(7)) ?? [];
  for (const row of rows) {
    let update: object = { checked_at: new Date().toISOString() };
    try {
      const status = await retrieveRatingEmail(key, row.provider_id);
      if (status.status && !(row.status === "delivered" && ["sent", "delayed"].includes(status.status))) {
        update = { ...update, ...status };
      }
    } catch {
      // Preserve the last verified status. A failed lookup is not a failed email.
    }
    verify(await supabaseAdmin.from(ledger).update(update).eq("id", row.id).eq("status", row.status));
    await wait(550);
  }
  return rows.length;
}

export async function processClubRatingEmailQueue(scope: "all" | "renewals" = "all") {
  if (!process.env.RESEND_API_KEY || staffSandboxEnabled()) {
    return { enabled: false, checked: 0, sent: 0, failed: 0, skipped: 0, statusChecks: 0 };
  }
  const started = Date.now();
  const cutoff = await ratingEmailCutover();
  if (cutoff) {
    const renewals = scope === "renewals" || process.env.CLUB_RATING_AUTOMATION_ENABLED !== "true";
    await Promise.all([
      ...clubs.map(club => stageRatingEmails(club, "notification", renewals, cutoff)),
      supabaseAdmin.rpc("queue_club_rating_renewal_reminders").then(verify),
    ]);
  }
  // A crashed worker can leave an ambiguous send. Preserve that state without a second send.
  const expired = verify(await supabaseAdmin.from(ledger).select("id").eq("status", "sending")
    .lt("claimed_at", new Date(Date.now() - 30 * 60_000).toISOString()).limit(12)) ?? [];
  for (const { id } of expired) {
    verify(await supabaseAdmin.rpc("finish_club_rating_resend", {
      p_id: id, p_status: "unconfirmed", p_provider_id: null, p_reason: "The previous submission could not be confirmed.",
    }));
  }
  const result = await processRatingDeliveries({ cutoff, limit: 40, stopAt: started + 55_000 });
  return { enabled: cutoff !== null, ...result, statusChecks: await refreshRatingStatuses() };
}
