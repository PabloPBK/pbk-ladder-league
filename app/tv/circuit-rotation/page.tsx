import { loadCircuitTvDisplay } from "@/lib/server/circuit-tv";
import { CircuitTvDisplay } from "../circuit-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "ZZ2 + MiLP Circuit Rotation TV Display" };

export default async function CircuitRotationTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay(["zz2", "milp"])} />;
}
