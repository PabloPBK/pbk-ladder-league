
import type { ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";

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
      <span className="block w-32 shrink-0 rounded-md bg-white px-2 py-1.5 md:w-full md:px-3 md:py-2.5">
        <Image src="/pbk-logo.png" width={1500} height={548} alt="Pickleball Kingdom"
          className="h-auto w-full" sizes="(min-width: 768px) 166px, 112px" />
      </span>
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
      <main className="min-h-screen bg-pbk-background text-white">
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
    <main className="min-h-screen bg-pbk-background text-white">
      <div className="grid min-h-screen md:grid-cols-[230px_minmax(0,1fr)]">

        {/* DESKTOP SIDEBAR */}
        <aside className="hidden border-r border-pbk-line bg-pbk-sidebar md:sticky md:top-0 md:flex md:h-screen md:flex-col">

          <div className="border-b border-pbk-line p-5">
            <OperationsBrand />
          </div>

          {/* NAVIGATION */}
          <div className="flex-1 overflow-y-auto p-3">
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-pbk-muted">
              Navigation
            </p>

            <Navigation />
          </div>

          {/* SYSTEM STATUS AND SIGN OUT */}
          <div className="border-t border-pbk-line p-4">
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
