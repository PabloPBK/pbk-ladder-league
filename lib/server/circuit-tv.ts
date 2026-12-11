import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { publicMilpStandings } from "@/lib/server/circuit";
import type { TvCircuit } from "@/lib/data/tv-assignment";
import { circuitTvRefreshSeconds, selectCircuitTvEvents, type CircuitTvRecord, type CircuitTvSchedule } from "@/lib/data/circuit-tv";
import { circuitMoney } from "@/zz2-site/lib/circuit-standings";

export const circuitTvCacheTag = (circuit: TvCircuit) => `published-${circuit}-circuit-tv`;
const readCircuitTv = (circuit: TvCircuit) => unstable_cache(async () => {
  const now = new Date();
  // Keep a two-day UTC margin for venue-local dates, then check the exact time zone.
  const earliestEnd = new Date(now.valueOf() - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const query = supabaseAdmin.from("tournaments")
    .select("id,name,start_date,end_date,is_milp,is_zz2_circuit,is_moneyball,status,publish_zz2,archived_at,logo_url,registration_url,registration_status,tournament_facilities(name,city,state,address,time_zone)")
    .eq("status", "published").eq("publish_zz2", true)
    .is("archived_at", null).gte("end_date", earliestEnd).order("start_date");
  switch (circuit) {
    case "milp": query.eq("is_milp", true); break;
    case "zz2": query.eq("is_zz2_circuit", true).eq("is_milp", false); break;
    case "moneyball": query.eq("is_moneyball", true); break;
  }
  const { data, error } = await query;
  if (error) throw error;

  const site = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const events = selectCircuitTvEvents((data ?? []) as unknown as CircuitTvRecord[], now, circuit).map((event) => ({
    ...event,
    // The image optimizer accepts only the existing public Operations Hub logo bucket.
    logo_url: site && event.logo_url?.startsWith(site + "/storage/v1/object/public/tournament-logos/")
      ? event.logo_url : null,
  }));
  return { events, refreshedAt: now.valueOf() };
}, [circuitTvCacheTag(circuit)], { tags: [circuitTvCacheTag(circuit)], revalidate: circuitTvRefreshSeconds });

const schedules = {
  zz2: readCircuitTv("zz2"),
  milp: readCircuitTv("milp"),
  moneyball: readCircuitTv("moneyball"),
};

async function loadSchedule(circuit: TvCircuit): Promise<CircuitTvSchedule> {
  const [snapshot, prize] = await Promise.all([
    schedules[circuit]().catch((error: unknown) => {
      console.error("Unable to read the Circuit TV schedule", circuit, error);
      return null;
    }),
    circuit === "milp"
      ? publicMilpStandings().then((value) => circuitMoney(value.current_cents)).catch((error: unknown) => {
        console.error("Unable to read the MiLP championship prize pool", error);
        return null;
      })
      : circuit === "zz2" ? circuitMoney(400_000) : null,
  ]);
  return { circuit, snapshot, prize };
}

export async function loadCircuitTvDisplay(circuits: readonly TvCircuit[]) {
  return { schedules: await Promise.all(circuits.map(loadSchedule)), now: Date.now() };
}
