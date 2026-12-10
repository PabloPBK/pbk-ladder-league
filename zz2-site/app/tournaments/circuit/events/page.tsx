import Link from "next/link";
import { TournamentGrid } from "../../../../components/TournamentGrid";
import { getUpcomingTournaments } from "../../../../lib/tournament-feed";

export const metadata = { title: "ZZ2 Tournament Circuit" };
export const dynamic = "force-dynamic";

export default async function CircuitTournaments() {
  const { events, error } = await getUpcomingTournaments();
  const circuitEvents = events.filter(event => event.is_zz2_circuit === true);

  return (
    <main className="min-h-[70vh] bg-[#f4f7fb] px-6 py-16 text-[#071b3a] sm:py-20">
      <div className="mx-auto max-w-7xl">
        <Link href="/tournaments/circuit" className="text-sm font-bold text-[#1350b6] hover:underline">← Circuit home</Link>
        <h1 className="mt-4 text-4xl font-black uppercase tracking-tight sm:text-5xl">ZZ2 Tournament Circuit</h1>
        <p className="mt-4 max-w-2xl text-slate-600">Browse upcoming ZZ2 Circuit tournaments.</p>
        {error ? <p role="status" className="mt-12 text-slate-600">Tournament listings are temporarily unavailable. Please check back shortly.</p>
          : circuitEvents.length === 0 ? <p className="mt-12 text-slate-600">No upcoming Circuit tournaments published yet.</p>
          : <TournamentGrid events={circuitEvents} />}
      </div>
    </main>
  );
}
