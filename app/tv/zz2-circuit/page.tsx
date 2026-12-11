import { loadCircuitTvDisplay } from "@/lib/server/circuit-tv";
import { CircuitTvDisplay } from "../circuit-display";

export const dynamic = "force-dynamic";
export const metadata = { title: "ZZ2 Tournament Circuit TV Display" };

export default async function CircuitTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay(["zz2"])} />;
}
