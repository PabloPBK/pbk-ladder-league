import { NextResponse } from "next/server";
import { isUuid } from "@/lib/data/league-listings";
import { seasonRevenueCsv, summarizeSeasonRevenue, type SeasonRevenueSession } from "@/lib/data/league-session-revenue";
import { getRevenueApiDenial } from "@/lib/server/require-revenue-admin";
import { getLeagueHistorySummaries } from "@/lib/server/league-history-summaries";
import { getLeagueSeasonStandings } from "@/lib/server/league-season-standings";
import { buildSeasonRevenuePdf } from "@/lib/server/season-revenue-pdf";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Season = {
  name: string;
  status: string;
  leagues: { name: string } | null;
  league_events: (SeasonRevenueSession & {
    id: string;
    league_event_prizes: { amount_cents: number } | null;
  })[];
};
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, { params }: { params: Promise<{ seasonId: string }> }) {
  const denial = await getRevenueApiDenial();
  if (denial) return denial;

  const { seasonId } = await params;
  if (!isUuid(seasonId)) return NextResponse.json({ error: "Invalid season." }, { status: 400 });

  try {
    const { data, error } = await supabaseAdmin.from("seasons")
      .select("name, status, leagues(name), league_events(id, event_date, session_number, name, status, league_event_prizes(amount_cents), league_session_revenue(member_count, nonmember_count, complimentary_count, session_prize_cents, season_prize_cents, updated_at))")
      .eq("id", seasonId).maybeSingle().overrideTypes<Season, { merge: false }>();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Season not found." }, { status: 404 });

    const league = data.leagues?.name?.trim() ?? "";
    const season = data.name;
    const sessions = data.league_events.map(({ league_event_prizes, ...session }) => {
      const recordedPrize = league_event_prizes?.amount_cents ?? null;
      const report = session.league_session_revenue;
      return {
        ...session,
        recorded_session_prize_cents: recordedPrize,
        league_session_revenue: report
          ? { ...report, session_prize_cents: report.session_prize_cents ?? recordedPrize }
          : null,
      };
    });
    const format = new URL(request.url).searchParams.get("format");
    if (format !== "pdf" && format !== "csv") {
      return NextResponse.json({ season, totals: summarizeSeasonRevenue(sessions) }, { headers });
    }

    const suffix = season.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "season";
    let body: string | ArrayBuffer;
    if (format === "pdf") {
      const [history, { standings }] = await Promise.all([
        getLeagueHistorySummaries(seasonId),
        getLeagueSeasonStandings(seasonId),
      ]);
      const winners = new Map(history.flatMap(({ id, winner }) =>
        winner && winner.wins + winner.losses > 0 ? [[id, winner.name] as const] : []
      ));
      body = await buildSeasonRevenuePdf(
        league, season, summarizeSeasonRevenue(sessions),
        sessions.map((session) => ({ ...session, winner: winners.get(session.id) })),
        { complete: data.status === "complete", leader: standings[0] },
      );
    } else {
      body = seasonRevenueCsv(league, season, sessions);
    }

    return new NextResponse(body, {
      headers: {
        ...headers,
        "Content-Type": format === "pdf" ? "application/pdf" : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${suffix}-revenue.${format}"`,
      },
    });
  } catch (error) {
    console.error("Unable to load season revenue:", error);
    return NextResponse.json({ error: "Unable to load the season revenue report." }, { status: 500 });
  }
}
