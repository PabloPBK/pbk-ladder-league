import { NextRequest, NextResponse } from "next/server";
import { invalidatePublicTournaments } from "@/lib/server/public-tournaments";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";
import { tournamentFailure } from "@/lib/server/tournament-responses";
import { isUuid } from "@/zz2-site/lib/league-contract";

const actions = ["archive", "restore", "complete", "cancel"];
type TournamentChange = {
  id: string;
  name: string;
  status: string;
  archived_at: string | null;
  public_registration_seen: boolean;
  publish_zz2: boolean;
};

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await staffTournamentClient("manage", { requireStaffSession: true });
    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!isUuid(id) || !actions.includes(body?.action)) {
      return NextResponse.json({ error: "Invalid tournament action." }, { status: 400 });
    }
    const { data, error } = await db.rpc("change_tournament_lifecycle", {
      tournament_id: id,
      requested_action: body.action,
    }).maybeSingle().overrideTypes<TournamentChange | null, { merge: false }>();
    if (error) throw error;
    if (!data?.id) return NextResponse.json({ error: "Tournament not found." }, { status: 404 });
    invalidatePublicTournaments();
    const { name, status, archived_at, public_registration_seen, publish_zz2 } = data;
    return NextResponse.json({
      tournament: { id, name, status, archived_at, public_registration_seen, publish_zz2 },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return tournamentFailure(error, "change the status of");
  }
}
