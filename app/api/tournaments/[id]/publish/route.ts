import { NextRequest, NextResponse } from "next/server";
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
    if (publish) {
      const { data, error } = await db.from("tournaments")
        .select("registration_status,registration_url").eq("id", id).maybeSingle();
      if (error) throw error;
      if (!data) return NextResponse.json({ error: "Tournament not found." }, { status: 404 });
      if (data.registration_status === "open" && !tournamentRegistrationUrl(data.registration_url)) {
        return NextResponse.json({ error: "Add a valid registration URL or select a different registration status." }, { status: 400 });
      }
    }

    const { data, error } = await db.from("tournaments").update({
      status: publish ? "published" : "draft",
      publish_zz2: publish,
      ...(publish ? {} : { publish_pbk_northwest: false }),
      updated_at: new Date().toISOString(),
    }).eq("id", id).select("id,name,status,publish_zz2,registration_status").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Tournament not found." }, { status: 404 });

    return NextResponse.json({
      success: true,
      tournament: data,
      destinations: publish ? [target === "production" ? "ZZ2 Pickleball" : "ZZ2 sandbox"] : [],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return tournamentFailure(error, "change publication for");
  }
}
