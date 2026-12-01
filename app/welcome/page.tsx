import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "PBK Northwest Access",
  description: "Choose staff access or find information for members and guests.",
};

const hub = "https://leagues.zz2pickleball.com";

export default function AccessPage() {
  return (
    <>
      <h1 className="mb-9 text-center text-4xl font-black tracking-tight sm:mb-11 sm:text-5xl">PBK Northwest</h1>

      <nav aria-label="Choose how to access PBK Northwest" className="grid gap-4 sm:grid-cols-2">
        <a href={`${hub}/login`} className="flex min-h-32 items-center justify-between gap-4 rounded-2xl border border-pbk-gold bg-pbk-gold p-6 text-pbk-ink transition-colors hover:bg-pbk-gold-hover sm:p-7">
          <span>
            <span className="block text-xl font-black sm:text-2xl">Staff Access</span>
            <span className="mt-1 block text-sm">Sign in to the Operations Hub</span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-2xl">→</span>
        </a>
        <Link href="/welcome/guest" className="flex min-h-32 items-center justify-between gap-4 rounded-2xl border border-pbk-line bg-pbk-panel p-6 transition-colors hover:border-pbk-blue-light hover:bg-pbk-sidebar sm:p-7">
          <span>
            <span className="block text-xl font-black sm:text-2xl">Member or Guest Access</span>
            <span className="mt-1 block text-sm text-pbk-muted">Schedules, standings, and upcoming events</span>
          </span>
          <span aria-hidden="true" className="shrink-0 text-2xl text-pbk-blue-light">→</span>
        </Link>
      </nav>
    </>
  );
}
