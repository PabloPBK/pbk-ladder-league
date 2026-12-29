import Form from "next/form";
import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { recentOpenPlayDates } from "@/lib/data/open-play-no-show-schedule";
import { dailyReviewFilter, dailyReviewRange, type DailyReviewSummary } from "@/lib/data/open-play-daily-review";
import { canUseStaffRoute } from "@/lib/data/staff-access-context";
import { readStaffAccessContext } from "@/lib/server/require-auth";
import { noShowToday } from "@/lib/data/open-play-no-show-billing";
import { noShowFacilityId, noShowFacilityName, noShowStatuses, type NoShowPlayerGroup, type NoShowQueueEntry, type NoShowStatus } from "@/lib/data/open-play-no-shows";
import { requireFacilityAdminPage } from "@/lib/server/require-facility-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { DailyReviewHistory } from "./DailyReviewHistory";
import { NoShowImport } from "./NoShowImport";
import { NoShowQueue } from "./NoShowQueue";
import { NoShowReportForm } from "./NoShowReportForm";

export const dynamic = "force-dynamic";

const path = "/admin/open-play-no-shows";
const pageSize = 50;
const maxNameLength = 160;
const labels = { pending: "Pending", charged: "Charged", reversed: "Reversals" };

export default async function OpenPlayNoShows({ searchParams }: {
  searchParams: Promise<{ status?: string; page?: string; q?: string; reviewEnd?: string; reviewFilter?: string }>;
}) {
  const user = await requireFacilityAdminPage(path, "lynnwood");

  const query = await searchParams;
  const status = query.status === "skipped" ? "reversed" : noShowStatuses.find((choice) => choice === query.status) ?? "pending";
  const nameSearch = status !== "pending" && typeof query.q === "string"
    ? query.q.replaceAll("\0", "").trim().slice(0, maxNameLength)
    : "";
  const needsChargeSearch = status === "charged" && !nameSearch;
  const pageNumber = Number(query.page);
  const page = !needsChargeSearch && Number.isSafeInteger(pageNumber) && pageNumber > 0 && pageNumber < 100_000 ? pageNumber : 1;
  const offset = (page - 1) * pageSize;
  const today = noShowToday();
  const range = dailyReviewRange(today, query.reviewEnd);
  const filter = dailyReviewFilter(query.reviewFilter);
  const historyQuery = {
    ...(query.reviewEnd && { reviewEnd: range.end }),
    ...(filter !== "all" && { reviewFilter: filter }),
  };
  const queueQuery = {
    ...(status !== "pending" && { status }),
    ...(page > 1 && { page: String(page) }),
    ...(nameSearch && { q: nameSearch }),
  };
  const [{ entries, groups, hasNextPage }, summary, access] = await Promise.all([
    loadQueue(status, offset, nameSearch), loadReviewSummary(range.start, range.end), readStaffAccessContext(),
  ]);
  const canManage = !access?.managed || canUseStaffRoute(access, { modules: ["open_play"], level: "manage", program: "no_show_tools" });

  return (
    <AppLayout title="Open-play no-shows" backLink={{ href: "/admin/programs/facility", label: "Facility Operations" }} description={noShowFacilityName + " · Review PodPlay no-shows and record charge outcomes."}>
      <div className="mx-auto max-w-5xl space-y-6">
        <DailyReviewHistory summary={summary} range={range} filter={filter} today={today}
          canManage={canManage} queueQuery={queueQuery} />
        <NoShowImport defaultDate={recentOpenPlayDates(today)[0]} today={today} />
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
          <h2 className="text-xl font-bold">No-show report</h2>
          <p className="mt-2 text-sm text-zinc-300">
            Choose the same start and end date for one day, or select a range for a week or month. Dates use Pacific time.
          </p>
          <NoShowReportForm today={today} />
        </section>
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
          <h2 className="text-xl font-bold">No-show queue</h2>
          <p className="mt-2 text-sm text-zinc-300">
            Start a review, confirm the player and attendance in PodPlay, and record the outcome here after handling it in your billing system.
          </p>
          <nav aria-label="Review status" className="my-4 flex flex-wrap gap-2">
            {noShowStatuses.map((choice) => (
              <Link key={choice} href={queueHref(historyQuery, choice, nameSearch)} aria-current={status === choice ? "page" : undefined}
                className={`rounded-lg border px-4 py-2 text-sm font-semibold ${status === choice ? "border-blue-400 bg-blue-950 text-blue-200" : "border-zinc-700 text-zinc-300 hover:bg-zinc-800"}`}>
                {labels[choice]}
              </Link>
            ))}
          </nav>
          {status !== "pending" && (
            <Form key={`${status}:${nameSearch}`} action={path} scroll={false} role="search" aria-label="Search no-show records"
              className="mb-4 flex flex-wrap items-end gap-3">
              <input type="hidden" name="status" value={status} />
              {Object.entries(historyQuery).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
              <label className="min-w-0 flex-1 text-sm font-semibold sm:max-w-xs">
                Search by player name
                <input type="search" name="q" defaultValue={nameSearch} maxLength={maxNameLength} autoComplete="off" required={status === "charged"}
                  placeholder="Enter a first or last name"
                  className="mt-1 block w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-white" />
              </label>
              <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">Search</button>
              {nameSearch && <Link href={queueHref(historyQuery, status)} scroll={false} className="px-2 py-2 text-sm font-semibold text-blue-300">Clear search</Link>}
            </Form>
          )}
          {(entries.length > 0 || groups.length > 0) ? (
            <NoShowQueue entries={entries} groups={groups} status={status} userId={user.id} canManage={canManage} />
          ) : (
            <p className="py-4 text-sm text-zinc-400">{needsChargeSearch ? "Search by player name to view charged records." : nameSearch ? "No players match that name on this tab." : "No entries on this page."}</p>
          )}
          {(page > 1 || hasNextPage) && (
            <nav aria-label="Queue pages" className="mt-4 flex gap-5 text-sm font-semibold text-blue-300">
              {page > 1 && <Link href={queueHref(historyQuery, status, nameSearch, page - 1)}>← Previous</Link>}
              {hasNextPage && <Link href={queueHref(historyQuery, status, nameSearch, page + 1)}>Next →</Link>}
            </nav>
          )}
        </section>
      </div>
    </AppLayout>
  );
}

function queueHref(historyQuery: Record<string, string>, status: NoShowStatus, nameSearch = "", page = 1) {
  const params = new URLSearchParams({ ...historyQuery, status });
  if (status !== "pending" && nameSearch) params.set("q", nameSearch);
  if (page > 1) params.set("page", String(page));
  return `${path}?${params}`;
}

async function loadReviewSummary(start: string, end: string) {
  const { data, error } = await supabaseAdmin.rpc("open_play_daily_review_summary", {
    review_facility: noShowFacilityId, range_start: start, range_end: end,
  });
  if (error) {
    console.error("Unable to load the Open Play daily review history:", error.code);
    return null;
  }
  return data as DailyReviewSummary;
}

async function loadQueue(status: NoShowStatus, offset: number, nameSearch: string) {
  // Do not load charged player records until a name has been entered.
  if (status === "charged" && !nameSearch) {
    return { entries: [], groups: [], hasNextPage: false };
  }
  if (status !== "pending") {
    const { data, error } = await supabaseAdmin.rpc("open_play_no_show_player_groups", {
      report_facility: noShowFacilityId, queue_status: status, group_offset: offset, group_limit: pageSize + 1, name_query: nameSearch,
    });
    if (error) throw new Error("Unable to load the grouped open-play no-show entries.");
    const groups = data as NoShowPlayerGroup[];
    return { entries: [], groups: groups.slice(0, pageSize), hasNextPage: groups.length > pageSize };
  }

  const queue = await supabaseAdmin.from("open_play_no_shows")
    .select("id,session_date,session_time,session_name,player_name,player_email,claimed_by,staff_name,claimed_at,resolved_at,skip_reason,status,charge_cents,reversal_cents,reversed_at,reversal_staff_name,reversal_reason,notes,notes_updated_at,notes_staff_name", { count: "exact" })
    .eq("facility_id", noShowFacilityId).eq("status", status)
    .order("session_date", { ascending: false }).order("session_time", { ascending: false })
    .order("id").range(offset, offset + pageSize - 1);
  if (queue.error) throw new Error("Unable to load the open-play no-show queue.");
  return { entries: queue.data as NoShowQueueEntry[], groups: [], hasNextPage: (queue.count ?? 0) > offset + queue.data.length };
}
