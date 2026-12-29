import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isUuid } from "@/lib/data/league-listings";
import { parseFinancialReport } from "@/lib/data/tournament-financial-report";
import { buildTournamentFinancialPdf } from "@/lib/server/tournament-financial-pdf";
import { tournamentFinancialAccess } from "@/lib/server/tournament-financial-access";
import { revenueApiDenial } from "@/lib/server/require-revenue-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Context = { params: Promise<{ id: string }> };
const response = { headers: { "Cache-Control": "private, no-store" } };

export async function GET(request: Request, { params }: Context) {
  let access;
  try { access = await tournamentFinancialAccess(); } catch (error) { return revenueApiDenial(error); }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Invalid report." }, { status: 400 });
  const { data, error } = await supabaseAdmin.from("tournament_financial_reports")
    .select("id, revision, updated_at, report").eq("id", id).in("facility_code", access.facilities).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to load report." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Report not found." }, { status: 404 });
  if (new URL(request.url).searchParams.get("format") !== "pdf") return NextResponse.json({ saved: data }, response);
  try {
    const report = parseFinancialReport(data.report);
    const pdf = await buildTournamentFinancialPdf(report);
    const name = report.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "tournament";
    return new NextResponse(pdf, { headers: { ...response.headers, "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}-financial-report.pdf"` } });
  } catch (error) {
    console.error("Tournament PDF failed:", error);
    return NextResponse.json({ error: "Unable to generate report PDF." }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: Context) {
  let access;
  try { access = await tournamentFinancialAccess(true); } catch (error) { return revenueApiDenial(error); }
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "Invalid report." }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body.revision !== "string" || !isUuid(body.revision)) return NextResponse.json({ error: "Reload this report before editing." }, { status: 400 });
  let report;
  try { report = parseFinancialReport(body.report); } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid report." }, { status: 400 });
  }
  if (!access.facilities.includes(report.facility)) return revenueApiDenial(new Error("REVENUE_ACCESS_DENIED"));
  const { data, error } = await supabaseAdmin.from("tournament_financial_reports")
    .update({ revision: randomUUID(), facility_code: report.facility, event_date: report.eventDate, report,
      updated_at: new Date().toISOString(), updated_by: access.user.id })
    .eq("id", id).eq("revision", body.revision).in("facility_code", access.facilities)
    .select("id, revision, updated_at, report").maybeSingle();
  if (error) {
    console.error("Tournament financial report update failed:", error);
    return NextResponse.json({ error: "Unable to update report." }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: "This report has changed or is unavailable. Reload before saving." }, { status: 409 });
  return NextResponse.json({ saved: data }, response);
}
