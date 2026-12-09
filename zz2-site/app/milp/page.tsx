import { TournamentGrid } from "../../components/TournamentGrid";
import { getUpcomingTournaments } from "../../lib/tournament-feed";

export const metadata = { title: "MiLP Events" };
export const dynamic = "force-dynamic";

export default async function MiLPEvents() {
  const { events, error } = await getUpcomingTournaments();
  const milpEvents = events.filter(event => event.is_milp === true);

  return (
    <main className="min-h-[70vh] bg-[#f4f7fb] px-6 py-16 text-[#071b3a] sm:py-20">
      <div className="mx-auto max-w-7xl">
        <h1 className="text-4xl font-black uppercase tracking-tight sm:text-5xl">MiLP Events</h1>
        <p className="mt-4 max-w-2xl text-slate-600">Upcoming Minor League Pickleball team tournaments.</p>
        {error ? <p role="status" className="mt-12 text-slate-600">Tournament listings are temporarily unavailable. Please check back shortly.</p>
          : milpEvents.length === 0 ? <p className="mt-12 text-slate-600">No upcoming MiLP tournaments published yet.</p>
          : <TournamentGrid events={milpEvents} />}
      </div>
    </main>
  );
}
