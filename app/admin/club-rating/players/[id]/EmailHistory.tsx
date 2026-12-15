"use client";

import { useActionState } from "react";
import type { RatingEmailHistory, RatingEmailStatus } from "@/lib/data/club-rating-email";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { resendRatingEmail } from "./email-actions";

const time = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });
const statusLabel: Record<RatingEmailStatus, string> = {
  pending: "Queued", sending: "Submitting", sent: "Sent", delivered: "Delivered", delayed: "Delayed",
  bounced: "Bounced", failed: "Failed", suppressed: "Suppressed", complained: "Spam complaint",
  cancelled: "Cancelled", unconfirmed: "Submission unconfirmed",
};
const date = (value: string) => time.format(new Date(value)) + " PT";

function RetryEmail({ row, playerId, club }: { row: RatingEmailHistory; playerId: string; club: StaffFacility }) {
  const [state, send, pending] = useActionState(resendRatingEmail, {});
  return <details className="mt-3">
    <summary className="w-fit cursor-pointer font-semibold text-pbk-gold">Resend Email</summary>
    <form action={send} className="mt-2 space-y-2">
      <input type="hidden" name="club" value={club} />
      <input type="hidden" name="player" value={playerId} />
      <input type="hidden" name="delivery" value={row.id} />
      <label className="block max-w-md space-y-1 text-sm">
        <span>{row.status === "bounced" ? "Corrected player email" : "Correct player email (optional)"}</span>
        <input className="w-full rounded-lg border border-pbk-line bg-pbk-background px-3 py-2"
          name="email" type="email" maxLength={254} required={row.status === "bounced"} disabled={pending || !!state.message} />
      </label>
      <p className="text-xs text-pbk-muted">A corrected address is saved to the player’s Club Rating profile.</p>
      <button className="rounded-lg bg-pbk-gold px-3 py-2 text-sm font-bold text-pbk-ink disabled:opacity-50"
        disabled={pending || !!state.message}>{pending ? "Queueing…" : "Queue Resend"}</button>
      {state.error && <p className="text-sm text-red-200" role="alert">{state.error}</p>}
      {state.message && <p className="text-sm text-emerald-200" role="status">{state.message}</p>}
    </form>
  </details>;
}

export function EmailHistory({ rows, playerId, club, canManage }: {
  rows: RatingEmailHistory[] | null; playerId: string; club: StaffFacility; canManage: boolean;
}) {
  return <section aria-labelledby="rating-email-history" className="space-y-3">
    <h2 id="rating-email-history" className="text-xl font-semibold">Email History</h2>
    {rows?.length ? <ul className="divide-y divide-pbk-line rounded-xl border border-pbk-line bg-pbk-panel">
      {rows.map(row => <li key={row.id} className="space-y-2 p-4">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="break-words font-semibold">{row.subject}</h3>
          <span className="rounded-full bg-pbk-sidebar px-2.5 py-1 text-xs font-semibold">
            {row.legacy && row.status === "sent" ? "Sent with previous provider" : statusLabel[row.status]}
          </span>
        </div>
        <dl className="grid gap-2 break-words text-sm sm:grid-cols-2">
          <div><dt className="text-pbk-muted">Recipient</dt><dd>{row.recipient_email}</dd></div>
          <div><dt className="text-pbk-muted">Notification</dt><dd className="capitalize">{row.notification_type.replaceAll("_", " ")}</dd></div>
          <div><dt className="text-pbk-muted">{row.sent_at ? "Sent" : "Created"}</dt><dd>{date(row.sent_at ?? row.created_at)}</dd></div>
          <div><dt className="text-pbk-muted">Resend message ID</dt><dd>{row.provider_id ?? "—"}</dd></div>
          {row.failure_reason && <div className="sm:col-span-2"><dt className="text-pbk-muted">Details</dt><dd>{row.failure_reason}</dd></div>}
        </dl>
        {canManage && row.retryable && <RetryEmail row={row} playerId={playerId} club={club} />}
      </li>)}
    </ul> : <p className="rounded-xl border border-pbk-line p-4 text-pbk-muted">
      {rows ? "No Club Rating emails are on file." : "Email history is temporarily unavailable."}
    </p>}
  </section>;
}
