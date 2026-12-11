import { NextRequest, NextResponse } from "next/server";
import { readTournamentForm } from "@/lib/data/tournaments";
import { readStaffAccessContext } from "@/lib/server/require-auth";
import { staffTournamentClient, tournamentPublicationTarget } from "@/lib/server/staff-tournament-client";
import { tournamentFailure } from "@/lib/server/tournament-responses";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: NextRequest) {
  try {
    const db = await staffTournamentClient("manage");
    const form = readTournamentForm(await request.json().catch(() => null));
    if ("error" in form) return NextResponse.json({ error: form.error }, { status: 400 });

    const { data, error } = await db.from("tournaments")
      .insert({ ...form.values, status: "draft", publish_zz2: false, publish_pbk_northwest: false })
      .select("id, name, status, registration_status, is_milp, is_zz2_circuit, is_moneyball").single();
    if (error) throw error;
    return NextResponse.json({ success: true, tournament: data }, { status: 201 });
  } catch (error) {
    return tournamentFailure(error, "create");
  }
}

export async function GET() {
  try {
    const db = await staffTournamentClient();
    const [events, facilities, sites, mappings, access] = await Promise.all([
      db.from("tournaments")
        .select("id,name,status,registration_status,is_milp,is_zz2_circuit,is_moneyball,start_date,end_date,facility_id,publish_zz2,archived_at,public_registration_seen,tournament_facilities(name,city,state,time_zone)")
        .order("start_date"),
      db.from("tournament_facilities").select("id,name").order("name"),
      supabaseAdmin.from("tournament_websites").select("id,name,is_connected"),
      supabaseAdmin.from("tournament_facility_websites").select("facility_id,website_id"),
      readStaffAccessContext(),
    ]);
    const failure = events.error ?? facilities.error ?? sites.error ?? mappings.error;
    if (failure) throw failure;

    const target = tournamentPublicationTarget();
    const tournaments = (events.data ?? []).map(tournament => {
      const eligible = new Set(["zz2", ...(mappings.data ?? [])
        .filter(({ facility_id }) => facility_id === tournament.facility_id).map(({ website_id }) => website_id)]);
      const destinations = (sites.data ?? []).filter(({ id }) => eligible.has(id));
      return { ...tournament, destinations };
    });
    const canManage = (target !== null || process.env.VERCEL_ENV !== "preview") &&
      (!access?.managed || access.permissions?.publishing === "manage");
    return NextResponse.json({ tournaments, facilities: facilities.data ?? [], canManage, target }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return tournamentFailure(error, "load");
  }
}
