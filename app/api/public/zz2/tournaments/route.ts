import { NextRequest, NextResponse } from "next/server";
import { publicTournaments } from "@/lib/server/public-tournaments";
import { isUuid } from "@/zz2-site/lib/league-contract";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get("id");
    if (id !== null && !isUuid(id)) return NextResponse.json({ error: "Invalid tournament." }, { status: 400 });

    const tournaments = await publicTournaments(id ?? undefined);
    if (id && !tournaments.length) return NextResponse.json({ error: "Tournament not found." }, { status: 404 });
    return NextResponse.json({ tournaments }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Public ZZ2 tournament feed failed:", error);
    return NextResponse.json({ error: "Tournament listings unavailable." }, { status: 503 });
  }
}
