import { NextResponse } from "next/server";

import { leagueCourtCutoffReached } from "@/lib/data/league-court-display";
import { isUuid } from "@/lib/data/league-listings";
import { getStaffApiDenial } from "@/lib/server/require-auth";
import { getLeagueCourtEnd } from "@/lib/server/league-tv";
import { getTVDatabase } from "@/lib/server/tv-database";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET(_request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const denial = await getStaffApiDenial();
  if (denial) return denial;

  const { eventId } = await params;
  if (!isUuid(eventId)) return NextResponse.json({ error: "Choose a league session." }, { status: 400 });

  try {
    const { data, error } = await getTVDatabase().from("tv_screens")
      .select("id, name, location").eq("is_active", true).order("name");
    if (error) throw error;
    return NextResponse.json({ screens: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Unable to list TVs for the league session", error);
    return NextResponse.json({ error: "Unable to load TVs." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const denial = await getStaffApiDenial();
  if (denial) return denial;

  const { eventId } = await params;
  const body = await request.json().catch(() => null);
  if (!isUuid(eventId) || typeof body?.screenId !== "string" || !isUuid(body.screenId)
    || (body.mode !== "courts" && body.mode !== "standings")) {
    return NextResponse.json({ error: "Choose a TV and league display." }, { status: 400 });
  }

  try {
    const { data: screen, error: screenError } = await getTVDatabase().from("tv_screens")
      .select("id, name").eq("id", body.screenId).eq("is_active", true).maybeSingle();
    if (screenError) throw screenError;
    if (!screen) return NextResponse.json({ error: "That TV is unavailable." }, { status: 404 });

    let scheduledEnd: string | null = null;
    if (body.mode === "courts") {
      const { data: event, error: eventError } = await supabaseAdmin.from("league_events")
        .select("id,season_id,event_date").eq("id", eventId).maybeSingle();
      if (eventError) throw eventError;
      if (event) {
        scheduledEnd = await getLeagueCourtEnd(event);
        if (leagueCourtCutoffReached(event.event_date, scheduledEnd)) {
          return NextResponse.json({ error: "The court assignment display closes 15 minutes before the scheduled session ends." }, { status: 409 });
        }
      }
    }

    const { data: assigned, error } = await supabaseAdmin.rpc("assign_league_session_tv", {
      p_screen_id: screen.id, p_event_id: eventId, p_mode: body.mode,
    });
    if (error) throw error;
    if (!assigned) {
      return NextResponse.json({ error: "Start the session and generate Round 1 before sending it to a TV." }, { status: 409 });
    }
    return NextResponse.json({ screenName: screen.name, scheduledEnd }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Unable to assign a league session TV", error);
    return NextResponse.json({ error: "Unable to send the session to that TV." }, { status: 500 });
  }
}
