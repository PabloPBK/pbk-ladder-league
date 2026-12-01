import type { ReactNode } from "react";
import { PbkLogo } from "@/components/layout/PbkLogo";

export default function WelcomeLayout({ children }: { children: ReactNode }) {
  return (
    <main className="pbk-operations relative grid min-h-svh place-items-center overflow-hidden bg-pbk-background px-5 py-14 text-white sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-gradient-to-b from-pbk-blue/40 to-transparent" />

      <div className="relative w-full max-w-3xl">
        <PbkLogo className="mx-auto mb-7 w-52 px-3 py-2 sm:w-60" sizes="(min-width: 640px) 240px, 208px" />
        {children}
      </div>
    </main>
  );
}
