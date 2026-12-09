import Link from "next/link";
import { redirect } from "next/navigation";
import { zz2CircuitRulesPath } from "../../../../components/CircuitTournamentBrand";
import { publicWebUrl } from "../../../../lib/league-contract";

export const metadata = { title: "ZZ2 Tournament Circuit Rules" };
export const dynamic = "force-dynamic";

export default function CircuitRulesPage() {
  const rulesUrl = publicWebUrl(process.env.ZZ2_CIRCUIT_RULES_URL?.trim() || null);
  if (rulesUrl) {
    const target = new URL(rulesUrl);
    const isThisPage = /^(www\.)?zz2pickleball\.com$/.test(target.hostname) &&
      target.pathname.replace(/\/$/, "") === zz2CircuitRulesPath;
    if (!isThisPage) redirect(rulesUrl);
  }

  return (
    <main className="min-h-[60vh] bg-[#f4f7fb] px-6 py-16 text-[#071b3a]">
      <div className="mx-auto max-w-3xl">
        <Link href="/tournaments/circuit" className="text-sm font-bold text-[#1350b6] hover:underline">
          ← Back to the Circuit
        </Link>
        <h1 className="mt-4 text-4xl font-black tracking-tight">ZZ2 Tournament Circuit Rules</h1>
        <p className="mt-4 text-slate-600">Rules coming soon.</p>
      </div>
    </main>
  );
}
