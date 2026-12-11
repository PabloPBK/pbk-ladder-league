import { readCircuitTv } from "@/lib/server/zz2-circuit-tv";
import { CircuitTvDisplay } from "./display";

export const dynamic = "force-dynamic";
export const metadata = { title: "ZZ2 Tournament Circuit TV Display" };

export default async function CircuitTvPage() {
  try {
    return <CircuitTvDisplay snapshot={await readCircuitTv()} now={Date.now()} />;
  } catch (error) {
    console.error("Unable to read the ZZ2 Circuit TV schedule", error);
    return <CircuitTvDisplay snapshot={null} now={Date.now()} />;
  }
}
