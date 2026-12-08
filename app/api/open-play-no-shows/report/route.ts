import { NextResponse } from "next/server";
import { noShowDailyCsv, noShowRangeCsv, type NoShowReportEvent, type NoShowReportRange } from "@/lib/data/open-play-no-show-billing";
import { noShowFacilityId, validCalendarDate } from "@/lib/data/open-play-no-shows";
import { buildNoShowReportPdf } from "@/lib/server/open-play-no-show-report-pdf";
import { requireFacilityAdmin, facilityAdminApiDenial } from "@/lib/server/require-facility-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(request: Request) {
  try {
    await requireFacilityAdmin("open_play", "view");
  } catch (error) {
    return facilityAdminApiDenial(error);
  }

  const params = new URL(request.url).searchParams;
  const singleDate = params.get("date");
  const legacy = singleDate !== null && !params.has("start") && !params.has("end");
  const start = legacy ? singleDate : params.get("start") ?? "";
  const end = legacy ? singleDate : params.get("end") ?? "";
  const by = params.get("by") ?? (legacy ? "recorded" : "session");
  const format = params.get("format") ?? (legacy ? "csv" : "pdf");
  if (!validCalendarDate(start) || !validCalendarDate(end) || start > end) {
    return NextResponse.json({ error: "Choose a valid start and end date. The end date must be on or after the start date." }, { status: 400 });
  }
  if ((by !== "session" && by !== "recorded") || (format !== "pdf" && format !== "csv")) {
    return NextResponse.json({ error: "Choose a valid report date filter and download format." }, { status: 400 });
  }

  try {
    const range: NoShowReportRange = { start, end, by };
    const { data, error } = await supabaseAdmin.rpc("open_play_no_show_date_range_report", {
      report_facility: noShowFacilityId, report_start: start, report_end: end, by_session_date: by === "session",
    });
    if (error) throw error;
    const events = data as NoShowReportEvent[];
    const contents = format === "pdf" ? await buildNoShowReportPdf(range, events)
      : legacy ? noShowDailyCsv(start, events) : noShowRangeCsv(range, events);
    const datePart = start === end ? start : `${start}_to_${end}`;
    return new Response(contents, {
      headers: {
        "Content-Type": format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="lynnwood-no-shows-${datePart}.${format}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const detail = error instanceof Error ? error.name : (error as { code?: string } | null)?.code;
    console.error("Unable to download the open-play no-show report:", detail);
    return NextResponse.json({ error: "Unable to download the report. Try again." }, { status: 500 });
  }
}
