import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";

export const dynamic = "force-dynamic";

export default async function CircuitManagement() {
  await staffTournamentClient("view", { requireStaffSession: true });
  return <AppLayout title="Circuit Management" backLink={{ href: "/", label: "Operations Hub" }}>
    <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-2">
      {[
        { id: "zz2", name: "ZZ2 Tournament Circuit", description: "Doubles results, championship standings and the $4,000 prize pool." },
        { id: "milp", name: "PNW MiLP Circuit — Road to Regionals", description: "Team event results, individual standings and approved prize contributions." },
      ].map(({ id, name, description }) => <Link key={id} href={"/admin/circuit-management/" + id} prefetch={false}
        className="rounded-xl border border-pbk-line bg-pbk-panel p-6 hover:border-pbk-gold focus-visible:outline-2 focus-visible:outline-pbk-gold">
        <h2 className="text-xl font-bold text-pbk-gold">{name}</h2>
        <p className="mt-2 text-pbk-muted">{description}</p>
      </Link>)}
    </div>
  </AppLayout>;
}
