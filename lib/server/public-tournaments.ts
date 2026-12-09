import "server-only";
import { tournamentHasEnded } from "@/lib/data/tournaments";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { tournamentRegistration, type PublicTournament } from "@/zz2-site/lib/tournament-contract";

const fields = "id,name,start_date,end_date,is_milp,is_zz2_circuit,description,registration_url,registration_status,registration_platform,logo_url,tournament_facilities(name,city,state,address,time_zone)";

export async function publicTournaments(id?: string) {
  const query = supabaseAdmin.from("tournaments").select(fields).eq("status", "published").eq("publish_zz2", true).is("archived_at", null);
  const { data, error } = await (id ? query.eq("id", id) : query.order("start_date"));
  if (error) throw error;

  const now = new Date();
  return ((data ?? []) as unknown as PublicTournament[]).flatMap((event) => {
    const ended = tournamentHasEnded(event, now);
    if (ended && !id) return [];
    const registration_status = ended && event.registration_status === "open" ? "closed" : event.registration_status;
    const { url } = tournamentRegistration({ ...event, registration_status });
    return [{ ...event, registration_status, registration_url: url }];
  });
}
