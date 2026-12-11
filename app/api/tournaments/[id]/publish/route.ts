import { NextRequest, NextResponse } from "next/server";
import { invalidatePublicTournaments } from "@/lib/server/public-tournaments";
import { staffTournamentClient, tournamentPublicationTarget } from "@/lib/server/staff-tournament-client";
import { tournamentFailure } from "@/lib/server/tournament-responses";
import { isUuid } from "@/zz2-site/lib/league-contract";
import { tournamentRegistrationUrl } from "@/zz2-site/lib/tournament-contract";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await staffTournamentClient("manage");
    const target = tournamentPublicationTarget();
    if (!target) return NextResponse.json({ error: "Publishing requires production or the isolated staff sandbox." }, { status: 403 });

    const { id } = await params;
    const body = await request.json().catch(() => null);
    if (!isUuid(id) || typeof body?.publish !== "boolean") {
      return NextResponse.json({ error: "Invalid publish action." }, { status: 400 });
    }

    const publish = body.publish;
    const { data: tournament, error: lookupError } = await db.from("tournaments")
      .select("status,archived_at,registration_status,registration_url").eq("id", id).maybeSingle();
    if (lookupError) throw lookupError;
    if (!tournament) return NextResponse.json({ error: "Tournament not found." }, { status: 404 });
    if (tournament.archived_at || !["draft", "published"].includes(tournament.status)) {
      return NextResponse.json({ error: "Only active drafts and published tournaments can change publication." }, { status: 409 });
    }
    if (publish && tournament.registration_status === "open" && !tournamentRegistrationUrl(tournament.registration_url)) {
      return NextResponse.json({ error: "Add a valid registration URL or select a different registration status." }, { status: 400 });
    }

    const { data, error } = await db.from("tournaments").update({
      status: publish ? "published" : "draft",
      publish_zz2: publish,
      ...(publish ? {} : { publish_pbk_northwest: false }),
      updated_at: new Date().toISOString(),
    }).eq("id", id).eq("status", tournament.status).is("archived_at", null)
      .select("id,name,status,publish_zz2,registration_status,public_registration_seen").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Tournament status changed. Refresh the list before publishing." }, { status: 409 });

    invalidatePublicTournaments();
    return NextResponse.json({
      success: true,
      tournament: data,
      destinations: publish ? [target === "production" ? "ZZ2 Pickleball" : "ZZ2 sandbox"] : [],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return tournamentFailure(error, "change publication for");
  }
}
