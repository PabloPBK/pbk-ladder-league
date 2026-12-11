import { NextRequest, NextResponse } from "next/server";
import { invalidatePublicTournaments } from "@/lib/server/public-tournaments";
import { readTournamentForm } from "@/lib/data/tournaments";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";
import { tournamentFailure } from "@/lib/server/tournament-responses";
import { isUuid } from "@/zz2-site/lib/league-contract";

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: "Tournament not found." }, { status: 404 });
const invalidId = () => NextResponse.json({ error: "Invalid tournament." }, { status: 400 });
const fields = "id,name,facility_id,start_date,end_date,description,registration_platform,registration_url,registration_status,is_milp,is_zz2_circuit,is_moneyball,logo_url,status,archived_at,tournament_facilities(name,city,state)";

export async function GET(_request: NextRequest, { params }: Context) {
  try {
    const db = await staffTournamentClient();
    const { id } = await params;
    if (!isUuid(id)) return invalidId();
    const { data, error } = await db.from("tournaments").select(fields).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) return notFound();
    return NextResponse.json({ tournament: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return tournamentFailure(error, "load");
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const db = await staffTournamentClient("manage");
    const { id } = await params;
    if (!isUuid(id)) return invalidId();
    const { data: existing, error: lookupError } = await db.from("tournaments")
      .select("registration_status").eq("id", id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!existing) return notFound();

    const form = readTournamentForm(await request.json().catch(() => null), existing.registration_status);
    if ("error" in form) return NextResponse.json({ error: form.error }, { status: 400 });

    const { data, error } = await db.from("tournaments")
      .update({ ...form.values, updated_at: new Date().toISOString() })
      .eq("id", id).select(fields).maybeSingle();
    if (error) throw error;
    if (!data) return notFound();
    if (data.status === "published" && !data.archived_at) invalidatePublicTournaments();
    return NextResponse.json({ tournament: data });
  } catch (error) {
    return tournamentFailure(error, "update");
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const db = await staffTournamentClient("manage", { requireStaffSession: true });
    const { id } = await params;
    if (!isUuid(id)) return invalidId();
    const expectedStatus = request.nextUrl.searchParams.get("expectedStatus") ?? "draft";
    if (expectedStatus !== "draft" && expectedStatus !== "published") {
      return NextResponse.json({ error: "Invalid tournament status." }, { status: 400 });
    }

    const { data, error } = await db.from("tournaments")
      .delete().eq("id", id).eq("status", expectedStatus).select("id").maybeSingle();
    if (error) throw error;
    if (!data) {
      const { data: existing, error: lookupError } = await db.from("tournaments").select("id").eq("id", id).maybeSingle();
      if (lookupError) throw lookupError;
      if (!existing) return notFound();
      return NextResponse.json({ error: "Tournament status changed. Refresh the list before deleting." }, { status: 409 });
    }
    if (expectedStatus === "published") invalidatePublicTournaments();
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return tournamentFailure(error, "delete");
  }
}
