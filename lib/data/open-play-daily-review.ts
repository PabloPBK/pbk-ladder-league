import { noShowStartDate, validNoShowDate } from "./open-play-no-shows";
import { recentOpenPlayDates, scheduleHistoryDays } from "./open-play-no-show-schedule";

export const dailyReviewLabels = {
  not_imported: "Not Imported",
  pending: "Pending Review",
  needs_confirmation: "Reviewed – Confirmation Needed",
  completed: "Completed",
};

export type DailyReviewStatus = keyof typeof dailyReviewLabels;
export type DailyReviewRow = {
  session_date: string;
  imported: number;
  pending: number;
  charged: number;
  reversed: number;
  status: DailyReviewStatus;
  completed_at: string | null;
  completed_by_name: string | null;
  version: number;
};

export type DailyReviewSummary = {
  rows: DailyReviewRow[];
  outstanding_count: number;
  last_completed_date: string | null;
};

export type DailyReviewFilter = "all" | "completed" | "outstanding";
export const dailyReviewFilters = { all: "All dates", completed: "Completed", outstanding: "Outstanding" };

function shiftDate(date: string, days: number) {
  const utcDate = new Date(date + "T00:00:00Z");
  utcDate.setUTCDate(utcDate.getUTCDate() + days);
  return utcDate.toISOString().slice(0, 10);
}

export function dailyReviewRange(today: string, requestedEnd?: string) {
  const defaultEnd = recentOpenPlayDates(today)[0];
  const end = typeof requestedEnd === "string" && validNoShowDate(requestedEnd) && requestedEnd <= today
    ? requestedEnd : defaultEnd;
  const firstDay = shiftDate(end, 1 - scheduleHistoryDays);
  const start = firstDay < noShowStartDate ? noShowStartDate : firstDay;
  const next = shiftDate(end, scheduleHistoryDays);
  return {
    start, end,
    older: start > noShowStartDate ? shiftDate(start, -1) : null,
    newer: end < defaultEnd ? (next > defaultEnd ? defaultEnd : next) : null,
  };
}

export function dailyReviewFilter(value?: string): DailyReviewFilter {
  return value === "completed" || value === "outstanding" ? value : "all";
}

export function filterDailyReviews(rows: DailyReviewRow[], filter: DailyReviewFilter) {
  return filter === "all" ? rows : rows.filter((row) => (row.status === "completed") === (filter === "completed"));
}
