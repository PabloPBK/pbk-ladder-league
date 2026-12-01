import type { Metadata } from "next";
import { PbkLogo } from "@/components/layout/PbkLogo";

export const metadata: Metadata = {
  title: "PBK Northwest Access",
  description: "Choose staff access or view the public facility schedule.",
};

const hub = "https://leagues.zz2pickleball.com";

export default function AccessPage() {
  return (
    <main className="pbk-operations relative grid min-h-svh place-items-center overflow-hidden bg-pbk-background px-5 py-14 text-white sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-gradient-to-b from-pbk-blue/40 to-transparent" />

      <div className="relative w-full max-w-3xl">
        <header className="mx-auto mb-9 max-w-xl text-center sm:mb-11">
          <PbkLogo className="mx-auto mb-7 w-52 px-3 py-2 sm:w-60" sizes="(min-width: 640px) 240px, 208px" />
          <h1 className="text-4xl font-black tracking-tight sm:text-5xl">PBK Northwest</h1>
        </header>

        <nav aria-label="Choose how to access PBK Northwest" className="grid gap-4 sm:grid-cols-2">
          <a href={`${hub}/login`} className="flex min-h-32 items-center justify-between gap-4 rounded-2xl border border-pbk-gold bg-pbk-gold p-6 text-pbk-ink transition-colors hover:bg-pbk-gold-hover sm:p-7">
            <span>
              <span className="block text-xl font-black sm:text-2xl">Staff Access</span>
              <span className="mt-1 block text-sm">Sign in to the Operations Hub</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-2xl">→</span>
          </a>
          <a href={`${hub}/schedule`} className="flex min-h-32 items-center justify-between gap-4 rounded-2xl border border-pbk-line bg-pbk-panel p-6 transition-colors hover:border-pbk-blue-light hover:bg-pbk-sidebar sm:p-7">
            <span>
              <span className="block text-xl font-black sm:text-2xl">Member or Guest Access</span>
              <span className="mt-1 block text-sm text-pbk-muted">View the public facility schedule</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-2xl text-pbk-blue-light">→</span>
          </a>
        </nav>
      </div>
    </main>
  );
}
