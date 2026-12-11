import { CircuitManager } from "../manager";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string; saved?: string; error?: string }> }) {
  return <CircuitManager circuit="milp" search={await searchParams} />;
}
