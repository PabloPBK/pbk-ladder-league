import "server-only";

import { unstable_cache } from "next/cache";
import { leagueCourtCutoffReached, linkedLeagueEndTime } from "@/lib/data/league-court-display";
import { buildLeagueSessionOptions } from "@/lib/data/league-session-schedule";
import { readFacilitySchedule } from "@/lib/server/facility-schedule";
import { circuitTvAssignment } from "@/lib/data/tv-assignment";
import { supabaseAdmin } from "@/lib/supabase-admin";

export type LeagueTvMode = "courts" | "standings";

const readLeagueCourtEnd = unstable_cache(async (eventId: string, seasonId: string, eventDate: string) => {
  const schedule = await readFacilitySchedule().catch(() => null);
  const linkedEnd = linkedLeagueEndTime(schedule?.schedule_data ?? null, eventId, eventDate);
  if (linkedEnd) return linkedEnd;

  const { data: listings, error: listingError } = await supabaseAdmin.from("league_listings")
    .select("status,registration_sessions").eq("season_id", seasonId).in("status", ["draft", "published"]);
  if (listingError) throw listingError;
  const published = (listings ?? []).filter(row => row.status === "published");
  const registrations = (published.length ? published : listings ?? []).flatMap(row =>
    Array.isArray(row.registration_sessions) ? row.registration_sessions.filter(entry =>
      typeof entry?.date === "string" && typeof entry?.start_time === "string"
    ) : []
  );
  if (!registrations.some(slot => slot.date === eventDate)) return null;

  const { data: events, error: eventsError } = await supabaseAdmin.from("league_events")
    .select("id,season_id,event_date,name,status,current_round,session_number,session_note,created_at").eq("season_id", seasonId);
  if (eventsError) throw eventsError;
  return buildLeagueSessionOptions(events ?? [], registrations, [], true)
    .find(slot => slot.event?.id === eventId)?.endTime ?? null;
}, ["league-court-scheduled-end"], { revalidate: 30 });

export async function getLeagueCourtEnd(event: { id: string; season_id: string; event_date: string }) {
  if (!event.event_date || !event.season_id) return null;
  try {
    return await readLeagueCourtEnd(event.id, event.season_id, event.event_date);
  } catch {
    console.error("Unable to load a scheduled end time for league court assignments");
    return null;
  }
}

export async function getLeagueTvOverride(screenId: string) {
  const { data, error } = await supabaseAdmin.from("league_tv_overrides")
    .select("event_id, mode, league_events!inner(id,status,season_id,event_date)").eq("screen_id", screenId)
    .eq("league_events.status", "active").maybeSingle();
  if (error) {
    console.error("Unable to load a league TV override", error.code);
    return null;
  }
  if (!data || (data.mode !== "courts" && data.mode !== "standings")) return null;
  if (data.mode === "courts") {
    const event = Array.isArray(data.league_events) ? data.league_events[0] : data.league_events;
    if (event && leagueCourtCutoffReached(event.event_date, await getLeagueCourtEnd(event))) return null;
  }
  return { eventId: data.event_id as string, mode: data.mode as LeagueTvMode };
}

export function tvPlayerRevision(
  baseRevision: string | null,
  assignment: Awaited<ReturnType<typeof getLeagueTvOverride>>,
  displayMode: string | null,
) {
  if (assignment) return JSON.stringify([baseRevision, assignment.eventId, assignment.mode]);
  return circuitTvAssignment(displayMode)
    ? JSON.stringify([baseRevision, displayMode, "embedded-display"])
    : baseRevision;
}
