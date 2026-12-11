import Link from "next/link";
import { TournamentDesignationBadge, zz2CircuitRulesPath } from "./CircuitTournamentBrand";
import { TournamentRegistration } from "./TournamentRegistration";
import type { PublicTournament } from "../lib/tournament-contract";

function dateParts(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}
function formatDateRange(start: string, end: string) {
  const a = dateParts(start), b = dateParts(end);
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
  const sameYear = a.getUTCFullYear() === b.getUTCFullYear();
  const sameMonth = sameYear && a.getUTCMonth() === b.getUTCMonth();
  if (start === end) return `${month.format(a)} ${a.getUTCDate()}, ${a.getUTCFullYear()}`;
  if (sameMonth) return `${month.format(a)} ${a.getUTCDate()}–${b.getUTCDate()}, ${a.getUTCFullYear()}`;
  if (sameYear) return `${month.format(a)} ${a.getUTCDate()} – ${month.format(b)} ${b.getUTCDate()}, ${a.getUTCFullYear()}`;
  return `${month.format(a)} ${a.getUTCDate()}, ${a.getUTCFullYear()} – ${month.format(b)} ${b.getUTCDate()}, ${b.getUTCFullYear()}`;
}
export function TournamentGrid({ events }: { events: PublicTournament[] }) {
  return (
    <div className="mt-10 grid gap-5 lg:grid-cols-2">
      {events.map(event => {
        const facility = event.tournament_facilities;
        const location = [facility?.name, facility?.city, facility?.state].filter(Boolean).join(", ") || "Location to be announced";
        const detailPath = `/tournaments/${event.id}`;
        const circuit = event.is_zz2_circuit === true;
        return (
          <article key={event.id} className={`flex flex-col overflow-hidden rounded-2xl bg-white transition-shadow hover:shadow-lg sm:flex-row ${
            circuit ? "border-2 border-[#b78113] shadow-[0_3px_15px_#c5912f36]" : "border border-[#dce4ee] shadow-sm"
          }`}>
            {(event.logo_url || !circuit) && (
              <Link href={detailPath} aria-label={`View ${event.name} details`} className={`flex h-48 shrink-0 items-center justify-center p-4 sm:h-auto sm:w-[38%] ${circuit ? "bg-[#fbf1d6]" : "bg-[#e9eef6]"}`}>
                {event.logo_url
                  ? <img src={event.logo_url} alt={`${event.name} event logo`} loading="lazy" className="max-h-40 w-full object-contain" />
                  : <span className="text-center text-2xl font-black uppercase tracking-widest text-[#143e83]">ZZ2<br />Pickleball</span>}
              </Link>
            )}
            <div className="flex min-w-0 flex-1 flex-col p-6">
              {(circuit || event.is_milp || event.is_moneyball) && <div className="mb-3 flex flex-wrap gap-2">
                {circuit && <TournamentDesignationBadge href={zz2CircuitRulesPath} label="ZZ2 Tournament Circuit" linkLabel="ZZ2 Tournament Circuit rules" />}
                {event.is_milp && <TournamentDesignationBadge href="/milp/rules" label="PNW MiLP Circuit" />}
                {event.is_moneyball && <TournamentDesignationBadge href="/moneyball" label="MoneyBall Event" />}
              </div>}
              <p className="text-sm font-extrabold text-[#1451b2]">{formatDateRange(event.start_date, event.end_date)}</p>
              <h2 className="mt-2 text-2xl font-black leading-tight">{event.name}</h2>
              <p className="mt-3 text-sm font-semibold text-slate-600">{location}</p>
              {event.description && <p className="mt-3 line-clamp-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">{event.description}</p>}
              <div className="mt-auto flex flex-wrap gap-2 pt-6">
                <Link href={detailPath} className="rounded-md border-2 border-[#1350b6] px-4 py-2.5 text-sm font-black text-[#1350b6] transition hover:bg-[#edf3ff]">Event Details</Link>
                <TournamentRegistration
                  event={event}
                  linkClassName="rounded-md bg-[#ffd22e] px-4 py-2.5 text-sm font-black text-[#071b3a] transition hover:bg-[#ffe36f]"
                  labelClassName="rounded-md bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-700"
                />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
