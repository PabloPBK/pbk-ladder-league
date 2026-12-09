import Image from "next/image";
import Link from "next/link";

export const zz2CircuitRulesPath = "/tournaments/circuit/rules";
export const zz2OfficialLogoPath = "/ZZ2%20Pura%20Vida%20Pickleball%20Logo.png";

export function CircuitTournamentLogos({ logo, name, brandSrc = zz2OfficialLogoPath }: {
  logo: string | null;
  name: string;
  brandSrc?: string;
}) {
  return (
    <div className="flex w-full items-center justify-center gap-2">
      <div className="w-full max-w-32 shrink overflow-hidden rounded bg-white">
        <Image src={brandSrc} alt="ZZ2 Pickleball — Pura Vida" width={1536} height={1024}
          unoptimized className="h-auto max-h-24 w-full object-contain" />
      </div>
      {logo && (
        <div className="w-full max-w-32 shrink overflow-hidden rounded bg-white p-1">
          <Image src={logo} alt={`${name} event logo`} width={128} height={96}
            unoptimized className="h-auto max-h-24 w-full object-contain" />
        </div>
      )}
    </div>
  );
}

export function CircuitTournamentBadges({ rulesHref = zz2CircuitRulesPath }: { rulesHref?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[#5d3b00]">
      <Link href={rulesHref} aria-label="ZZ2 Tournament Circuit rules"
        className="inline-flex min-h-8 items-center gap-2 rounded bg-[#fae8ae] px-2 py-1 text-xs font-black hover:bg-[#f8d878] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#986400]">
        <span className="underline decoration-[#b78113] underline-offset-2">ZZ2 Tournament Circuit</span>
        <span aria-hidden="true" className="text-xl font-black leading-none text-[#986400]">$$$</span>
      </Link>
      <span className="rounded bg-[#fcf0c9] px-2 py-1 text-xs font-bold">Prize Money Event</span>
    </div>
  );
}
