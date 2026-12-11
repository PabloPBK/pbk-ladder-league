import { loadCircuitTvDisplay } from "@/lib/server/circuit-tv";
import { CircuitTvDisplay } from "../circuit-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "PNW MiLP Circuit — Road to Regionals TV Display" };

export default async function MilpCircuitTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay(["milp"])} />;
}
