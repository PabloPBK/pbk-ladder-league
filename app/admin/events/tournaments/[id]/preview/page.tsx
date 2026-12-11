import Link from "next/link";
import { notFound } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { readStaffAccessContext } from "@/lib/server/require-auth";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";
import { isUuid } from "@/zz2-site/lib/league-contract";
import { TournamentRegistration } from "@/zz2-site/components/TournamentRegistration";

export const dynamic = "force-dynamic";

export default async function Preview({ params }: { params: Promise<{ id: string }> }) {
  const tournamentDb = await staffTournamentClient();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const { data: event } = await tournamentDb.from("tournaments")
    .select("id,name,status,archived_at,start_date,end_date,description,registration_url,registration_status,logo_url,tournament_facilities(name,city,state,address)")
    .eq("id", id).maybeSingle();
  if (!event) notFound();

  const access = await readStaffAccessContext();
  const canManage = !access?.managed || access.permissions?.publishing === "manage";
  const facility = event.tournament_facilities as unknown as {
    name: string; city: string | null; state: string | null; address: string | null;
  } | null;
  const location = facility
    ? [facility.name, facility.address, facility.city, facility.state].filter(Boolean).join(", ")
    : "To be announced";
  const date = event.start_date === event.end_date ? event.start_date : `${event.start_date} – ${event.end_date}`;

  return (
    <AppLayout title={event.name} description={date}
      backLink={{ href: "/admin/events/tournaments", label: "Tournament Management" }}>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-xl border border-yellow-400/50 bg-yellow-400/10 p-4 text-yellow-300">
          <strong>STAFF PREVIEW — {event.archived_at ? "ARCHIVED" : event.status.toUpperCase()}</strong>
          <p className="mt-1 text-sm">This page is private. Previewing does not publish the tournament.</p>
        </div>
        {canManage && !event.archived_at && <Link href={`/admin/events/tournaments/${id}/edit`} className="inline-block font-bold text-yellow-400">
          Edit Tournament
        </Link>}
        {event.logo_url && <div className="rounded-2xl bg-white/10 p-6">
          <img src={event.logo_url} alt="" className="max-h-60 object-contain" />
        </div>}
        <div className="rounded-2xl bg-white/5 p-7">
          <h2 className="text-xl font-bold">Location</h2>
          <p className="mt-2 text-zinc-300">{location}</p>
          {event.description && <p className="mt-8 whitespace-pre-wrap leading-relaxed text-zinc-200">{event.description}</p>}
          <TournamentRegistration event={event as Parameters<typeof TournamentRegistration>[0]["event"]} preview linkClassName=""
            labelClassName="mt-8 inline-block rounded-xl bg-white/10 px-7 py-4 font-bold text-white" />
        </div>
      </div>
    </AppLayout>
  );
}
