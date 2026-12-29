import { NextResponse } from "next/server";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";

export const runtime = "nodejs";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const { user, db } = await requireClubRatingWorkspace("operate");
    const body = await request.json().catch(() => null);
    if (!body || typeof body.sessionId !== "string" || !uuid.test(body.sessionId) ||
        typeof body.videoId !== "string" || !uuid.test(body.videoId) ||
        typeof body.reason !== "string" || body.reason.trim().length < 10 || body.reason.trim().length > 500) {
      return NextResponse.json({ error: "A valid game and deletion reason of 10 to 500 characters are required." }, { status: 400 });
    }
    const { data, error } = await db.rpc("delete_open_club_rating_game", {
      p_session_id: body.sessionId, p_video_id: body.videoId,
      p_reason: body.reason.trim(), p_staff_user_id: user.id,
    });
    if (error) {
      const status = error.code === "PT404" ? 404 : error.code === "PT409" ? 409 : error.code === "PT400" ? 400 : 500;
      if (status === 500) console.error("Club Rating game deletion failed:", error.code);
      return NextResponse.json({ error: status === 500 ? "Unable to remove the game." : error.message }, { status });
    }
    return NextResponse.json({ success: true, result: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "AUTH_REQUIRED") return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    if (message === "STAFF_ACCESS_DENIED") return NextResponse.json({ error: "Staff access is required." }, { status: 403 });
    console.error("Club Rating game deletion API failed");
    return NextResponse.json({ error: "Unable to remove the game." }, { status: 500 });
  }
}
