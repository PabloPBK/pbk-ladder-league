import { NextResponse } from "next/server";
import { getLeagueHistorySummaries } from "@/lib/server/league-history-summaries";

export async function GET() {
  try {
    return NextResponse.json({ events: await getLeagueHistorySummaries() });
  } catch (error) {
    console.error("Unable to load league history", error);
    return NextResponse.json({ error: "Unable to load league history." }, { status: 500 });
  }
}
