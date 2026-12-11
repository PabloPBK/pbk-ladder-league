import { getMilpStandings } from "../../../lib/circuit-standings";
import { CircuitStandingsTable } from "../../../components/CircuitStandingsTable";

export const metadata = { title: "2027 PNW MiLP Circuit Standings" };
export const dynamic = "force-dynamic";

export default async function Standings({ searchParams }: { searchParams: Promise<{ gender?: string }> }) {
  const [data, search] = await Promise.all([getMilpStandings(), searchParams]);
  return <CircuitStandingsTable data={data} gender={search.gender} base="/milp" title={metadata.title} name="MiLP Circuit" />;
}
