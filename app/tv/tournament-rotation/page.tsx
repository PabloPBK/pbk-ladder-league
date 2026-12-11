import { loadCircuitTvDisplay } from "@/lib/server/circuit-tv";
import { circuitTvAssignments } from "@/lib/data/tv-assignment";
import { CircuitTvDisplay } from "../circuit-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "MoneyBall + ZZ2 + MiLP Rotation TV Display" };

export default async function TournamentRotationTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay(circuitTvAssignments.all.sources)} />;
}
