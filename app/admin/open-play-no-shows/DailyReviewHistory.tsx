"use client";

import Form from "next/form";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  dailyReviewFilters, dailyReviewLabels, filterDailyReviews,
  type DailyReviewFilter, type DailyReviewRow, type DailyReviewSummary, type dailyReviewRange,
} from "@/lib/data/open-play-daily-review";
import { noShowStartDate } from "@/lib/data/open-play-no-shows";

const path = "/admin/open-play-no-shows";
const dateLabel = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeZone: "UTC",
});
const weekdayLabel = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const completionLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});
const statusStyle = {
  not_imported: "border-zinc-600 bg-zinc-800 text-zinc-200",
  pending: "border-orange-500/50 bg-orange-950 text-orange-200",
  needs_confirmation: "border-amber-500/50 bg-amber-950 text-amber-200",
  completed: "border-emerald-500/50 bg-emerald-950 text-emerald-200",
};
const linkStyle = "rounded-lg border border-zinc-600 px-3 py-2 text-sm font-semibold hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-blue-400";

function calendarDay(value: string) {
  return new Date(value + "T00:00:00Z");
}

export function DailyReviewHistory({ summary, range, filter, today, canManage, queueQuery }: {
  summary: DailyReviewSummary | null;
  range: ReturnType<typeof dailyReviewRange>;
  filter: DailyReviewFilter;
  today: string;
  canManage: boolean;
  queueQuery: Record<string, string>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  function href(end: string, status: DailyReviewFilter) {
    return path + "?" + new URLSearchParams({ ...queueQuery, reviewEnd: end, reviewFilter: status }) + "#daily-review-history";
  }

  async function update(row: DailyReviewRow) {
    if (busy) return;
    const reopening = row.status === "completed";
    const todayNeedsConfirmation = !reopening && row.session_date === today;
    if (todayNeedsConfirmation && !window.confirm("Confirm that all of today’s Open Play sessions have ended.")) return;
    if (!reopening && !todayNeedsConfirmation && row.status === "not_imported" &&
        !window.confirm("Mark this date as completed with zero recorded no-shows?")) return;

    setBusy(row.session_date);
    setNotice(null);
    try {
      const response = await fetch("/api/open-play-no-shows/daily-review", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: row.session_date, version: row.version, action: reopening ? "reopen" : "complete",
          confirmEnded: todayNeedsConfirmation,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409) router.refresh();
        throw new Error(data?.error || "Unable to update the daily review.");
      }
      setNotice({ ok: true, message: dateLabel.format(calendarDay(row.session_date)) + (reopening ? " reopened." : " marked completed.") });
      router.refresh();
    } catch (error) {
      setNotice({ ok: false, message: error instanceof Error ? error.message : "Unable to update the daily review." });
    } finally {
      setBusy(null);
    }
  }

  const rows = summary ? filterDailyReviews(summary.rows, filter) : [];

  return (
    <section id="daily-review-history" className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
      <h2 className="text-xl font-bold">Daily Review History</h2>
      <p className="mt-2 text-sm text-zinc-300">Dates and completion times use Pacific time.</p>

      {summary && <dl className="my-4 flex flex-wrap gap-5 text-sm">
        <div><dt className="text-zinc-300">Last completed date</dt>
          <dd className="font-semibold">{summary.last_completed_date ? dateLabel.format(calendarDay(summary.last_completed_date)) : "None yet"}</dd></div>
        <div><dt className="text-zinc-300">Outstanding in this range</dt><dd className="font-semibold">{summary.outstanding_count}</dd></div>
      </dl>}

      <div className="my-4 flex flex-wrap items-end justify-between gap-4">
        <nav aria-label="Daily review filters" className="flex flex-wrap gap-2">
          {(Object.entries(dailyReviewFilters) as [DailyReviewFilter, string][]).map(([value, label]) =>
            <Link key={value} href={href(range.end, value)} prefetch={false} aria-current={value === filter ? "page" : undefined}
              className={linkStyle + (value === filter ? " border-blue-400 bg-blue-950 text-blue-200" : "")}>{label}</Link>)}
        </nav>
        <Form key={range.end} action={path + "#daily-review-history"} className="flex flex-wrap items-end gap-2">
          {Object.entries(queueQuery).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
          <input type="hidden" name="reviewFilter" value={filter} />
          <label className="text-sm font-semibold">Ending date
            <input required type="date" min={noShowStartDate} max={today} name="reviewEnd" defaultValue={range.end}
              className="mt-1 block rounded-lg border border-zinc-600 bg-zinc-950 px-2 py-2 text-white" />
          </label>
          <button type="submit" className={linkStyle}>Show dates</button>
        </Form>
      </div>

      {notice && <p role={notice.ok ? "status" : "alert"} className={"my-4 text-sm " + (notice.ok ? "text-emerald-300" : "text-red-300")}>{notice.message}</p>}
      {!summary ? <p role="alert" className="text-sm text-red-300">Daily review history is temporarily unavailable.</p>
        : rows.length === 0 ? <p className="text-sm text-zinc-300">No dates match this filter.</p>
        : <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="text-zinc-300"><tr>
              {["Session date", "Imported", "Pending", "Charged", "Reversed", "Status", "Completed by"].map(label =>
                <th key={label} scope="col" className="px-2 py-2 font-semibold">{label}</th>)}
              {canManage && <th scope="col" className="px-2 py-2 font-semibold">Action</th>}
            </tr></thead>
            <tbody>{rows.map(row => {
              const day = calendarDay(row.session_date);
              return <tr key={row.session_date} className="border-t border-zinc-700">
                <th scope="row" className="px-2 py-3 font-semibold">
                  <time dateTime={row.session_date} className="block whitespace-nowrap">{dateLabel.format(day)}</time>
                  <span className="font-normal text-zinc-400">{weekdayLabel.format(day)}</span>
                </th>
                <td className="px-2 py-3">{row.imported}</td><td className="px-2 py-3">{row.pending}</td>
                <td className="px-2 py-3">{row.charged}</td><td className="px-2 py-3">{row.reversed}</td>
                <td className="px-2 py-3"><span className={"inline-block rounded-lg border px-2 py-1 text-xs font-semibold " + statusStyle[row.status]}>{dailyReviewLabels[row.status]}</span></td>
                <td className="px-2 py-3">
                  {row.status === "completed" && row.completed_at ? <>
                    <span className="block break-words">{row.completed_by_name}</span>
                    <time dateTime={row.completed_at} className="block text-xs text-zinc-400">{completionLabel.format(new Date(row.completed_at))}</time>
                  </> : <span aria-label="No completion recorded">—</span>}
                </td>
                {canManage && <td className="px-2 py-3">
                  {row.status === "pending" ? <span className="text-xs text-orange-200">Resolve pending records</span>
                    : <button type="button" onClick={() => void update(row)} disabled={busy !== null}
                      aria-label={(row.status === "completed" ? "Reopen " : "Mark Date as Completed: ") + dateLabel.format(day)}
                      className={linkStyle + " disabled:opacity-50"}>
                      {busy === row.session_date ? "Saving…" : row.status === "completed" ? "Reopen Date" : "Mark Date as Completed"}
                    </button>}
                </td>}
              </tr>;
            })}</tbody>
          </table>
        </div>}
      <nav aria-label="Daily review dates" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-zinc-300">
        {range.older && <Link href={href(range.older, filter)} prefetch={false} className={linkStyle}>← Older dates</Link>}
        <p>{dateLabel.format(calendarDay(range.start))} – {dateLabel.format(calendarDay(range.end))}</p>
        {range.newer && <Link href={href(range.newer, filter)} prefetch={false} className={linkStyle}>Newer dates →</Link>}
      </nav>
    </section>
  );
}
