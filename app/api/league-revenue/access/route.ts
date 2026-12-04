import { NextResponse } from "next/server";
import { getRevenueApiDenial } from "@/lib/server/require-revenue-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

const responseOptions = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: Request) {
  const denial = await getRevenueApiDenial();
  if (denial) return denial;
  if (new URL(request.url).searchParams.get("include") !== "report-status") {
    return NextResponse.json({ allowed: true }, responseOptions);
  }

  const savedEventIds: string[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabaseAdmin.from("league_session_revenue")
      .select("event_id").order("event_id").range(start, start + pageSize - 1);
    if (error) {
      console.error("Unable to check saved league revenue reports", error);
      return NextResponse.json({ allowed: true, savedEventIds: null }, responseOptions);
    }
    const rows = data ?? [];
    savedEventIds.push(...rows.map(({ event_id }) => event_id));
    if (rows.length < pageSize) break;
  }

  return NextResponse.json({ allowed: true, savedEventIds }, responseOptions);
}
