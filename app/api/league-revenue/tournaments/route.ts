import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { parseFinancialReport } from "@/lib/data/tournament-financial-report";
import { tournamentFinancialAccess } from "@/lib/server/tournament-financial-access";
import { revenueApiDenial } from "@/lib/server/require-revenue-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

const response = { headers: { "Cache-Control": "private, no-store" } };
export async function GET() {
  let access;
  try { access = await tournamentFinancialAccess(); } catch (error) { return revenueApiDenial(error); }
  const { data, error } = await supabaseAdmin.from("tournament_financial_reports")
    .select("id, revision, updated_at, report").in("facility_code", access.facilities)
    .order("event_date", { ascending: false }).order("updated_at", { ascending: false }).limit(1000);
  if (error) {
    console.error("Tournament financial report list failed:", error);
    return NextResponse.json({ error: "Unable to load tournament reports." }, { status: 500 });
  }
  return NextResponse.json({ reports: data }, response);
}

export async function POST(request: Request) {
  let access;
  try { access = await tournamentFinancialAccess(true); } catch (error) { return revenueApiDenial(error); }
  let report;
  try { report = parseFinancialReport(await request.json()); } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid report." }, { status: 400 });
  }
  if (!access.facilities.includes(report.facility)) return revenueApiDenial(new Error("REVENUE_ACCESS_DENIED"));
  const { data, error } = await supabaseAdmin.from("tournament_financial_reports")
    .insert({ id: randomUUID(), revision: randomUUID(), facility_code: report.facility, event_date: report.eventDate,
      report, created_by: access.user.id, updated_by: access.user.id })
    .select("id, revision, updated_at, report").single();
  if (error) {
    console.error("Tournament financial report create failed:", error);
    return NextResponse.json({ error: "Unable to save tournament report." }, { status: 500 });
  }
  return NextResponse.json({ saved: data }, { ...response, status: 201 });
}
