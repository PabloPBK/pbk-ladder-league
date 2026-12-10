import Link from "next/link";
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
        <section className="rounded-xl bg-[#071b3a] p-8 text-white"><p className="font-bold uppercase tracking-widest text-amber-300">2027 PNW MiLP Circuit</p><h1 className="mt-3 text-4xl font-black uppercase sm:text-5xl">Road to Regionals</h1><p className="mt-5 text-lg">Starting championship cash prize pool</p><p className="text-5xl font-black text-amber-300">$1,000</p><p className="mt-3">The prize pool grows with registrations throughout the season. Individual men’s and women’s standings, even when teammates change.</p><Link href="/milp/rules" className="mt-6 inline-block rounded-md bg-amber-300 px-5 py-3 font-bold text-slate-900">Circuit rules and scoring</Link></section><h2 className="mt-10 text-3xl font-black">Upcoming MiLP Events</h2>
        <p className="mt-4 max-w-2xl text-slate-600">Upcoming Minor League Pickleball team tournaments.</p>
        {error ? <p role="status" className="mt-12 text-slate-600">Tournament listings are temporarily unavailable. Please check back shortly.</p>
          : milpEvents.length === 0 ? <p className="mt-12 text-slate-600">No upcoming MiLP tournaments published yet.</p>
          : <TournamentGrid events={milpEvents} />}
      </div>
    </main>
  );
}
