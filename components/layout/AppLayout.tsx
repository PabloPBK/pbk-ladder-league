
import type { ReactNode } from "react";
import Link from "next/link";
import { PbkLogo } from "@/components/layout/PbkLogo";

import { SignOutButton } from "@/components/auth/SignOutButton";
import { Navigation } from "@/components/navigation/Navigation";

type AppLayoutProps = {
  title: string;
  description?: ReactNode;
  headerAside?: ReactNode;
  children: ReactNode;
  showNavigation?: boolean;
};

function OperationsBrand() {
  return (
    <Link href="/" aria-label="Pickleball Kingdom Northwest Operations Hub"
      className="group flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pbk-gold md:block">
      <PbkLogo className="w-32 md:w-full md:px-3 md:py-2.5" sizes="(min-width: 768px) 166px, 112px" />
      <span className="block text-sm font-bold leading-tight text-pbk-muted group-hover:text-pbk-gold md:mt-3">
        PBK Northwest
      </span>
    </Link>
  );
}

export function AppLayout({
  title,
  description,
  headerAside,
  children,
  showNavigation = true,
}: AppLayoutProps) {
  if (!showNavigation) {
    return (
      <main className="pbk-operations min-h-screen bg-pbk-background text-white">
        <section className="w-full px-4 pb-24 pt-6 sm:px-6 md:px-8 md:pb-10 md:pt-8 xl:px-10">
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-pbk-line pb-5 sm:gap-8">
            <div className="min-w-0 border-l-4 border-pbk-gold pl-3 sm:pl-4">
              <h1 className="text-2xl font-bold text-white sm:text-3xl">
                {title}
              </h1>

              {description && (
                <p className="mt-1 text-sm text-pbk-muted sm:text-base">
                  {description}
                </p>
              )}
            </div>
            {headerAside}
          </div>

          {children}
        </section>
      </main>
    );
  }

  return (
    <main className="pbk-operations min-h-screen bg-pbk-background text-white">
      <div className="grid min-h-screen md:grid-cols-[230px_minmax(0,1fr)]">

        {/* DESKTOP SIDEBAR */}
        <aside className="contents md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-r md:border-pbk-line md:bg-pbk-sidebar">

          <div className="hidden border-b border-pbk-line p-5 md:block">
            <OperationsBrand />
          </div>

          {/* NAVIGATION */}
          <div className="contents md:block md:flex-1 md:overflow-y-auto md:p-3">
            <p className="mb-2 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-pbk-muted md:block">
              Navigation
            </p>

            <Navigation />
          </div>

          {/* SYSTEM STATUS AND SIGN OUT */}
          <div className="hidden border-t border-pbk-line p-4 md:block">
            <div className="rounded-xl border border-pbk-line bg-pbk-panel px-3 py-3">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-green-400" />

                <p className="text-xs font-semibold text-zinc-300">
                  Operations system ready
                </p>
              </div>

              <SignOutButton />
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT */}
        <div className="min-w-0">

          <header className="border-b border-pbk-line bg-pbk-sidebar px-4 py-4 md:hidden">
            <OperationsBrand />
          </header>

          {/* PAGE CONTENT */}
          <section className="w-full px-4 pb-24 pt-6 sm:px-6 md:px-8 md:pb-10 md:pt-8 xl:px-10">
            <div className="mb-6 flex items-center justify-between gap-4 border-b border-pbk-line pb-5 sm:gap-8">
              <div className="min-w-0 border-l-4 border-pbk-gold pl-3 sm:pl-4">
                <h2 className="text-2xl font-bold text-white sm:text-3xl">
                  {title}
                </h2>

                {description && (
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-pbk-muted sm:text-base">
                    {description}
                  </p>
                )}
              </div>
              {headerAside}
            </div>

            {children}
          </section>
        </div>
      </div>
    </main>
  );
}
