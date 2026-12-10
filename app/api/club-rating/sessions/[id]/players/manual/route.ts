import { NextResponse } from "next/server";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { isUuid } from "@/zz2-site/lib/league-contract";

type Context = { params: Promise<{ id: string }> };

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  if (message === "AUTH_REQUIRED") return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (message === "STAFF_ACCESS_DENIED") return NextResponse.json({ error: "Club Rating staff access is required." }, { status: 403 });
  console.error("Manual Club Rating roster request failed:", error);
  return NextResponse.json({ error: "Unable to update the session roster." }, { status: 500 });
}

export async function GET(request: Request, { params }: Context) {
  try {
    const { db } = await requireClubRatingWorkspace("operate");
    const { id } = await params;
    const search = new URL(request.url).searchParams.get("search")?.trim() ?? "";
    if (!isUuid(id) || search.length < 2 || search.length > 200) {
      return NextResponse.json({ error: "Enter at least two characters to search for a player." }, { status: 400 });
    }

    // Escape LIKE metacharacters. Keep this query within the active club workspace.
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const [session, result] = await Promise.all([
      db.from("club_rating_sessions").select("status").eq("id", id).maybeSingle(),
      db.from("club_rating_players").select("id,full_name,email")
        .ilike(search.includes("@") ? "email" : "full_name", pattern)
        .order("full_name").order("id").limit(20),
    ]);
    if (session.error || result.error) throw session.error ?? result.error;
    if (!session.data) return NextResponse.json({ error: "Session not found." }, { status: 404 });
    if (!["scheduled", "in_progress"].includes(session.data.status)) {
      return NextResponse.json({ error: "This session can no longer accept players." }, { status: 409 });
    }

    return NextResponse.json({ players: result.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { db } = await requireClubRatingWorkspace("operate");
    const { id } = await params;
    const input = await request.json().catch(() => null);
    if (!isUuid(id) || !input || typeof input !== "object" || Array.isArray(input)) {
      return NextResponse.json({ error: "Invalid session or player request." }, { status: 400 });
    }
    const playerId = input.playerId;
    const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (playerId !== undefined && (typeof playerId !== "string" || !isUuid(playerId))) {
      return NextResponse.json({ error: "Invalid player ID." }, { status: 400 });
    }
    if (playerId === undefined && (!name || name.length > 200 || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return NextResponse.json({ error: "Enter a player name and a valid email address." }, { status: 400 });
    }

    const { data, error } = await db.rpc("add_club_rating_session_player", {
      p_session_id: id,
      p_player_id: playerId ?? null,
      p_name: name || null,
      p_email: email || null,
    });
    if (error) {
      const status = error.code === "PT404" ? 404 : error.code === "PT409" ? 409 : error.code === "22023" ? 400 : null;
      if (status) return NextResponse.json({ error: error.message }, { status });
      throw error;
    }

    return NextResponse.json({ playerName: data });
  } catch (error) {
    return failure(error);
  }
}
