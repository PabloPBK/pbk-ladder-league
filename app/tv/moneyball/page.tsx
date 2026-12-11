import { loadCircuitTvDisplay } from "@/lib/server/circuit-tv";
import { circuitTvAssignments } from "@/lib/data/tv-assignment";
import { CircuitTvDisplay } from "../circuit-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "MoneyBall Events TV Display" };

export default async function MoneyballTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay(circuitTvAssignments.moneyball.sources)} />;
}
