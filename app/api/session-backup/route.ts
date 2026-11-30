import { NextResponse } from "next/server";
import { isUuid } from "@/lib/data/league-listings";
import { getSessionSnapshot, LeagueHistoryError } from "@/lib/server/league-event-history";
import { getStaffApiDenial } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  const denial = await getStaffApiDenial();
  if (denial) return denial;

  const body = await request.json().catch(() => null);
  const eventId: unknown = body?.eventId;
  const playerIds: unknown = body?.playerIds;
  if ((eventId != null && (typeof eventId !== "string" || !isUuid(eventId))) ||
      !Array.isArray(playerIds) || playerIds.length > 250 ||
      playerIds.some((id) => typeof id !== "string" || !isUuid(id))) {
    return NextResponse.json({ error: "Invalid session or roster." }, { status: 400 });
  }

  try {
    const snapshot = typeof eventId === "string" ? await getSessionSnapshot(eventId) : null;
    const ids = [...new Set<string>([...playerIds, ...snapshot?.roster.map(({ id }) => id) ?? []])];
    const ratings = ids.length
      ? await supabaseAdmin.from("club_rating_players").select("league_player_id, club_rating")
        .in("league_player_id", ids).not("club_rating", "is", null)
      : { data: [], error: null };
    if (ratings.error) throw ratings.error;

    const clubRatings = Object.fromEntries((ratings.data ?? []).map((row) =>
      [row.league_player_id, row.club_rating]));
    return NextResponse.json({ snapshot, clubRatings }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (error instanceof LeagueHistoryError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Unable to load session backup:", error);
    return NextResponse.json({ error: "Unable to read the saved session backup." }, { status: 500 });
  }
}
