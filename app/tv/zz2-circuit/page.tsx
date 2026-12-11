import { loadCircuitTvDisplay } from "@/lib/server/zz2-circuit-tv";
import { CircuitTvDisplay } from "./display";

export const dynamic = "force-dynamic";
export const metadata = { title: "ZZ2 Tournament Circuit TV Display" };

export default async function CircuitTvPage() {
  return <CircuitTvDisplay {...await loadCircuitTvDisplay()} />;
}
