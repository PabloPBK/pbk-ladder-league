import type { PublicTournament } from "./tournament-contract";

export async function getUpcomingTournaments(): Promise<{ events: PublicTournament[]; error: boolean }> {
  const base = process.env.TOURNAMENT_FEED_URL;
  if (!base) return { events: [], error: true };
  try {
    const response = await fetch(base, { cache: "no-store" });
    if (!response.ok) throw new Error("Tournament feed unavailable");
    const json: { tournaments?: PublicTournament[] } = await response.json();
    return { events: Array.isArray(json.tournaments) ? json.tournaments : [], error: false };
  } catch {
    return { events: [], error: true };
  }
}
