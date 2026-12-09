import Link from "next/link";
import { TournamentGrid } from "../../components/TournamentGrid";
import { getUpcomingTournaments } from "../../lib/tournament-feed";

export const dynamic = "force-dynamic";

export default async function Tournaments() {
  const { events, error } = await getUpcomingTournaments();
  return <main className="min-h-[70vh] bg-[#f4f7fb] px-6 py-16 text-[#071b3a] sm:py-20">
    <div className="mx-auto max-w-7xl">
      <p className="text-xs font-black uppercase tracking-[.25em] text-[#1350b6]">ZZ2 Pickleball</p>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="text-4xl font-black uppercase tracking-tight sm:text-5xl">Upcoming Tournaments</h1>
          <p className="mt-4 max-w-2xl text-slate-600">Find your next competition, explore event details, and register in just a few clicks.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!error && events.length > 0 && <p className="rounded-full border border-[#d8e0ec] bg-white px-4 py-2 text-sm font-bold text-[#1350b6]">{events.length} upcoming {events.length === 1 ? "event" : "events"}</p>}
          <Link href="/tournaments/circuit" className="rounded-md border border-[#b78113] bg-[#fbf1d6] px-4 py-2 text-sm font-bold text-[#5d3b00] hover:bg-[#fae8ae]">
            ZZ2 Tournament Circuit
          </Link>
        </div>
      </div>
      {error ? <p role="status" className="mt-12 text-slate-600">Tournament listings are temporarily unavailable. Please check back shortly.</p>
        : events.length === 0 ? <p className="mt-12 text-slate-600">No upcoming tournaments published yet.</p>
        : <TournamentGrid events={events} />}
    </div>
  </main>;
}
