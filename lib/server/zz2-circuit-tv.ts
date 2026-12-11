import "server-only";
import { unstable_cache } from "next/cache";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { circuitTvRefreshSeconds, selectCircuitTvEvents, type CircuitTvRecord } from "@/lib/data/zz2-circuit-tv";

export const circuitTvCacheTag = "published-zz2-circuit-tv";
const readCircuitTv = unstable_cache(async () => {
  const now = new Date();
  // Keep a two-day UTC margin for venue-local dates, then check the exact time zone.
  const earliestEnd = new Date(now.valueOf() - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data, error } = await supabaseAdmin.from("tournaments")
    .select("id,name,start_date,end_date,is_milp,is_zz2_circuit,status,publish_zz2,archived_at,logo_url,registration_url,registration_status,tournament_facilities(name,city,state,address,time_zone)")
    .eq("status", "published").eq("publish_zz2", true).eq("is_zz2_circuit", true)
    .eq("is_milp", false).is("archived_at", null).gte("end_date", earliestEnd).order("start_date");
  if (error) throw error;

  const site = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const events = selectCircuitTvEvents((data ?? []) as unknown as CircuitTvRecord[], now).map((event) => ({
    ...event,
    // The image optimizer accepts only the existing public Operations Hub logo bucket.
    logo_url: site && event.logo_url?.startsWith(site + "/storage/v1/object/public/tournament-logos/")
      ? event.logo_url : null,
  }));
  return { events, refreshedAt: now.valueOf() };
}, [circuitTvCacheTag], { tags: [circuitTvCacheTag], revalidate: circuitTvRefreshSeconds });

export async function loadCircuitTvDisplay() {
  const snapshot = await readCircuitTv().catch((error: unknown) => {
    console.error("Unable to read the ZZ2 Circuit TV schedule", error);
    return null;
  });
  return { snapshot, now: Date.now() };
}
