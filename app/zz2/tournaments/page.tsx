import Link from "next/link";
import { publicTournaments } from "@/lib/server/public-tournaments";
import { CircuitTournamentBadges, CircuitTournamentLogos, zz2CircuitRulesPath, zz2OfficialLogoPath } from "@/zz2-site/components/CircuitTournamentBrand";
import { TournamentRegistration } from "@/zz2-site/components/TournamentRegistration";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Upcoming Pickleball Tournaments | ZZ2 Pickleball",
  description: "Find upcoming ZZ2 Pickleball tournaments and registration details.",
};

export default async function ZZ2TournamentsPage() {
  const { events, error } = await publicTournaments().then(
    events => ({ events, error: false }),
    () => ({ events: [], error: true }),
  );

  return (
    <main className="min-h-screen bg-[#090e1c] text-white">
      <header className="border-b border-white/10 px-6 py-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <Link href="/zz2/tournaments" className="text-2xl font-black tracking-wider text-yellow-400">ZZ2 PICKLEBALL</Link>
          <Link href="https://zz2pickleball.com/tournaments/circuit" className="text-sm font-semibold text-yellow-400 hover:underline">ZZ2 Tournament Circuit</Link>
        </div>
      </header>
      <section className="mx-auto max-w-6xl px-6 py-14">
        <p className="font-bold uppercase tracking-[.25em] text-yellow-400">Play. Compete. Connect.</p>
        <h1 className="mt-3 text-4xl font-black md:text-6xl">Upcoming Tournaments</h1>
        <p className="mt-5 max-w-2xl text-zinc-300">Explore upcoming events, find your division and register directly with the tournament organizer.</p>
        {error ? <p className="mt-10 text-red-300">Tournament listings are temporarily unavailable.</p>
          : events.length === 0 ? <p className="mt-12 rounded-2xl border border-white/10 p-8 text-zinc-300">No upcoming tournaments have been published yet. Check back soon.</p>
          : <div className="mt-12 grid gap-6 md:grid-cols-2">
            {events.map(event => {
              const facility = event.tournament_facilities;
              const location = [facility?.name, facility?.city, facility?.state].filter(Boolean).join(", ") || "Location to be announced";
              const circuit = event.is_zz2_circuit === true;
              return (
                <article key={event.id} className={`overflow-hidden rounded-2xl bg-white/5 ${circuit ? "border-2 border-[#b78113]" : "border border-white/15"}`}>
                  {circuit ? (
                    <div className="flex h-48 items-center bg-[#fbf1d6] p-5">
                      <CircuitTournamentLogos logo={event.logo_url} name={event.name} brandSrc={`https://zz2pickleball.com${zz2OfficialLogoPath}`} />
                    </div>
                  ) : event.logo_url && (
                    <div className="flex h-48 items-center justify-center bg-white/10 p-5">
                      <img src={event.logo_url} alt="" className="max-h-full max-w-full object-contain" />
                    </div>
                  )}
                  <div className="p-7">
                    {circuit && <CircuitTournamentBadges rulesHref={`https://zz2pickleball.com${zz2CircuitRulesPath}`} />}
                    <p className="text-sm font-bold uppercase tracking-wider text-yellow-400">{event.start_date}{event.end_date !== event.start_date ? " – " + event.end_date : ""}</p>
                    <h2 className="mt-3 text-2xl font-black">{event.name}</h2>
                    <p className="mt-2 text-zinc-300">{location}</p>
                    {event.description && <p className="mt-4 line-clamp-4 whitespace-pre-line text-sm text-zinc-400">{event.description}</p>}
                    <div className="mt-6 flex flex-wrap gap-3">
                      <Link href={`/zz2/tournaments/${event.id}`} className="rounded-lg border border-yellow-400 px-5 py-3 font-bold text-yellow-400">Event Details</Link>
                      <TournamentRegistration event={event} linkClassName="rounded-lg bg-yellow-400 px-5 py-3 font-bold text-black" labelClassName="rounded-lg bg-white/10 px-5 py-3 font-bold text-white" />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>}
      </section>
    </main>
  );
}
