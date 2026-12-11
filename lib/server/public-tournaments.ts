import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { tournamentHasEnded } from "@/lib/data/tournaments";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { tournamentRegistration, type PublicTournament } from "@/zz2-site/lib/tournament-contract";

const fields = "id,name,start_date,end_date,is_milp,is_zz2_circuit,is_moneyball,description,registration_url,registration_status,registration_platform,logo_url,tournament_facilities(name,city,state,address,time_zone)";
const listingTag = "published-zz2-tournaments:" + process.env.NEXT_PUBLIC_SUPABASE_URL;

async function queryPublicTournaments(id?: string) {
  const query = supabaseAdmin.from("tournaments").select(fields)
    .eq("status", "published").eq("publish_zz2", true).is("archived_at", null);
  // Keep a two-day UTC margin before applying the exact venue-local date.
  const earliestEnd = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const { data, error } = await (id ? query.eq("id", id) : query.gte("end_date", earliestEnd).order("start_date").order("id"));
  if (error) throw error;
  return (data ?? []) as unknown as PublicTournament[];
}

const publicSchedule = unstable_cache(() => queryPublicTournaments(), [listingTag], {
  tags: [listingTag],
  revalidate: 900,
});

export function invalidatePublicTournaments() {
  revalidateTag(listingTag, { expire: 0 });
}

export async function publicTournaments(id?: string) {
  const events = await (id ? queryPublicTournaments(id) : publicSchedule());
  const now = new Date();
  return events.flatMap((event) => {
    const ended = tournamentHasEnded(event, now);
    if (ended && !id) return [];
    const registration_status = ended && event.registration_status === "open" ? "closed" : event.registration_status;
    const { url } = tournamentRegistration({ ...event, registration_status });
    return [{ ...event, registration_status, registration_url: url }];
  });
}
