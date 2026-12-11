import { getZz2Standings } from "../../../../lib/circuit-standings";
import { CircuitStandingsTable } from "../../../../components/CircuitStandingsTable";

export const metadata = { title: "2027 ZZ2 Tournament Circuit Standings" };
export const dynamic = "force-dynamic";

export default async function Standings({ searchParams }: { searchParams: Promise<{ gender?: string }> }) {
  const [data, search] = await Promise.all([getZz2Standings(), searchParams]);
  return <CircuitStandingsTable data={data} gender={search.gender} base="/tournaments/circuit" title={metadata.title} name="ZZ2 Circuit" />;
}
