import Link from "next/link";
import { circuitMoney, getMilpStandings } from "../../../lib/circuit-standings";

export const metadata = { title: "2027 PNW MiLP Circuit Standings" };
export const dynamic = "force-dynamic";

function printedDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "America/Los_Angeles" })
    .format(new Date(value.length === 10 ? value + "T12:00:00-08:00" : value));
}

export default async function MilpStandings({ searchParams }: { searchParams: Promise<{ gender?: string }> }) {
  const [data, search] = await Promise.all([getMilpStandings(), searchParams]);
  const gender = search.gender === "women" ? "women" : "men";
  const rows = data?.standings.filter((row) => row.gender === gender) ?? [];
  return (
    <main className="min-h-[70vh] bg-[#f4f7fb] text-[#071b3a]">
      <section className="bg-[#071b3a] px-6 py-12 text-white">
        <div className="mx-auto max-w-6xl">
          <Link href="/milp" className="font-bold text-amber-300 hover:underline">← MiLP Circuit</Link>
          <h1 className="mt-5 text-4xl font-black">2027 PNW MiLP Circuit Standings</h1>
          <p className="mt-4 text-lg">Championship cash prize pool</p>
          <p className="text-4xl font-black text-amber-300">{data ? circuitMoney(data.current_cents) : "Temporarily unavailable"}</p>
          {data?.last_updated && <p className="mt-3 text-sm">Last updated {printedDate(data.last_updated)}</p>}
        </div>
      </section>
      <section className="mx-auto max-w-6xl space-y-4 px-6 py-8">
        <nav aria-label="Championship standings divisions" className="flex gap-2">
          {(["men", "women"] as const).map((division) => (
            <Link key={division} aria-current={gender === division ? "page" : undefined}
              className={"rounded-lg px-5 py-2 font-bold " + (gender === division ? "bg-[#071b3a] text-white" : "bg-white text-[#071b3a]")}
              href={"/milp/standings?gender=" + division}>{division === "men" ? "Men" : "Women"}</Link>
          ))}
        </nav>
        {!data ? <p role="status">Standings are temporarily unavailable.</p> : !rows.length ? <p>No results have been published for this championship.</p> : (
          <div className="overflow-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left">
              <thead className="bg-slate-100"><tr>
                {["Rank", "Player", "Tournaments", "Points", "Gold", "Silver", "Bronze"].map((heading) => <th scope="col" key={heading} className="p-3">{heading}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((entry, index) => (
                  <tr key={entry.name + index} className="border-t border-slate-200 align-top">
                    <td className="p-3">{entry.rank}</td>
                    <th scope="row" className="min-w-64 p-3">
                      {entry.name}
                      <details className="mt-1 text-sm font-normal">
                        <summary className="cursor-pointer text-blue-800">Tournament results</summary>
                        <ul className="mt-2 space-y-2">
                          {entry.results.map((result, item) => (
                            <li key={item}>{result.tournament} · {printedDate(result.date)}<br />
                              <span className="text-slate-600">{result.division} · Place {result.place} · {result.points} pts {result.counted ? "counted" : "excluded by best result"}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </th>
                    <td className="p-3">{entry.tournaments}</td><td className="p-3 font-bold">{entry.points}</td>
                    <td className="p-3">{entry.gold}</td><td className="p-3">{entry.silver}</td><td className="p-3">{entry.bronze}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
