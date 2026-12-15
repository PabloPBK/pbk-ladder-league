import "server-only";

import type { RatingEmailHistory } from "@/lib/data/club-rating-email";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { ratingDatabase, ratingEmailCutover } from "./club-rating-email-worker";
import { verify } from "./staff-messaging-query";

type Tracked = Omit<RatingEmailHistory, "retryable"> & {
  source: string; source_id: string; retry_of: string | null; staff_notice: boolean;
};
type Legacy = Pick<RatingEmailHistory, "id" | "recipient_email" | "subject" | "created_at" | "sent_at"> & {
  delivery_status: RatingEmailHistory["status"]; last_error: string | null; notification_type?: string;
};
const count = 50;

export async function readRatingEmailHistory(club: StaffFacility, playerId: string) {
  const db = ratingDatabase(club);
  const legacyFields = "id,recipient_email,subject,delivery_status,last_error,created_at,sent_at";
  const [tracked, queue, announcements, cutoff] = await Promise.all([
    supabaseAdmin.from("club_rating_email_deliveries")
      .select("id,recipient_email,subject,notification_type,status,provider_id,created_at,sent_at,failure_reason,source,source_id,retry_of,staff_notice")
      .eq("club", club).eq("player_id", playerId).order("created_at", { ascending: false }).limit(count),
    db.from("club_rating_notifications").select(legacyFields + ",notification_type")
      .eq("club_rating_player_id", playerId).order("created_at", { ascending: false }).limit(count),
    db.from("club_rating_announcement_emails").select(legacyFields)
      .eq("club_rating_player_id", playerId).order("created_at", { ascending: false }).limit(count),
    ratingEmailCutover(),
  ]);
  const records = (verify(tracked) ?? []) as Tracked[];
  const history: RatingEmailHistory[] = [];
  const trackedSources = new Set(records.map(row => row.source + "/" + row.source_id));
  const submittedRetries = new Set(records.map(row => row.retry_of));
  const blocked = records.some(row => !row.staff_notice && (row.status === "complained" || row.status === "suppressed"));
  for (const row of records) {
    history.push({ ...row, retryable: !!cutoff && !blocked && !row.staff_notice &&
      !submittedRetries.has(row.id) && ["failed", "bounced"].includes(row.status) });
  }
  for (const [source, data] of [["notification", verify(queue)], ["announcement", verify(announcements)]] as const) {
    for (const row of (data ?? []) as Legacy[]) {
      if (trackedSources.has(source + "/" + row.id)) continue;
      const held = row.delivery_status === "pending" && (!cutoff || row.created_at < cutoff);
      history.push({
        id: row.id, recipient_email: row.recipient_email, subject: row.subject, created_at: row.created_at,
        sent_at: row.sent_at, notification_type: row.notification_type ?? "rating_announcement",
        status: row.delivery_status, provider_id: null, retryable: false, legacy: true,
        failure_reason: held ? "Held during the provider migration." : row.last_error,
      });
    }
  }
  return history.sort((a, b) => (b.sent_at ?? b.created_at).localeCompare(a.sent_at ?? a.created_at)).slice(0, count);
}
