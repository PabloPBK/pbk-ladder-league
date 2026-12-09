import Link from "next/link";

export const zz2CircuitRulesPath = "/tournaments/circuit/rules";
export const zz2OfficialLogoPath = "/ZZ2%20Pura%20Vida%20Pickleball%20Logo.png";

export function CircuitTournamentBadge({ rulesHref = zz2CircuitRulesPath }: { rulesHref?: string }) {
  return (
    <div className="mb-3 text-[#5d3b00]">
      <Link href={rulesHref} aria-label="ZZ2 Tournament Circuit rules"
        className="inline-flex min-h-8 items-center gap-2 rounded bg-[#fae8ae] px-2 py-1 text-xs font-black hover:bg-[#f8d878] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#986400]">
        <span className="underline decoration-[#b78113] underline-offset-2">ZZ2 Tournament Circuit</span>
        <span aria-hidden="true" className="text-xl font-black leading-none text-[#986400]">$$$</span>
      </Link>
    </div>
  );
}
