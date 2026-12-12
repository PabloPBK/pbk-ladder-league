
import type { ReactNode } from "react";
import Link from "next/link";

import { SignOutButton } from "@/components/auth/SignOutButton";
import { Navigation } from "@/components/navigation/Navigation";
import { StaffInboxNotice } from "@/components/navigation/StaffInboxNotice";
import { WorkspaceBackLink, type WorkspaceBackLinkProps } from "./WorkspaceBackLink";

type AppLayoutProps = {
  title: string;
  description?: ReactNode;
  headerAside?: ReactNode;
  backLink?: WorkspaceBackLinkProps;
  children: ReactNode;
  showNavigation?: boolean;
  showStaffInbox?: boolean;
};

function OperationsBrand() {
  return (
    <Link href="/" aria-label="Pickleball Kingdom Northwest Operations Hub"
      className="group flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pbk-gold md:block">
      
      <span className="block text-sm font-bold leading-tight text-[#b4c5db] group-hover:text-pbk-gold ">
        PBK Northwest
      </span>
    </Link>
  );
}

export function AppLayout({
  title,
  description,
  headerAside,
  backLink,
  children,
  showNavigation = true,
  showStaffInbox = false,
}: AppLayoutProps) {
  if (!showNavigation) {
    return (
      <main className="pbk-operations min-h-screen bg-[#0f1726] text-white">
        <section className="w-full px-4 pb-24 pt-6 sm:px-6 md:px-8 md:pb-10 md:pt-8 xl:px-10">
          {backLink && <WorkspaceBackLink {...backLink} />}
          <div className="mb-6 flex items-center justify-between gap-4 border-b border-[#33465d] pb-5 sm:gap-8">
            <div className="min-w-0 border-l-4 border-pbk-gold pl-3 sm:pl-4">
              <h1 className="text-2xl font-bold text-white sm:text-3xl">
                {title}
              </h1>

              {description && (
                <p className="mt-1 text-sm text-[#b4c5db] sm:text-base">
                  {description}
                </p>
              )}
            </div>
            {headerAside}
          </div>

          {showStaffInbox && <StaffInboxNotice showWhenRead />}
          {children}
        </section>
      </main>
    );
  }

  return (
    <main className="pbk-operations min-h-screen bg-[#0f1726] text-white">
      <div className="grid min-h-screen md:grid-cols-[230px_minmax(0,1fr)]">

        {/* DESKTOP SIDEBAR */}
        <aside className="contents md:sticky md:top-0 md:flex md:h-screen md:flex-col md:border-r md:border-[#33465d] md:bg-[#111e32]">

          <div className="hidden shrink-0 border-b border-[#33465d] p-5 md:block">
            <OperationsBrand />
          </div>

          {/* NAVIGATION */}
          <div className="contents md:block md:min-h-0 md:flex-1 md:overflow-y-auto md:p-3 md:[scrollbar-width:thin] md:[scrollbar-color:#33465d_#111e32]">
            <p className="mb-2 hidden px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#b4c5db] md:block">
              Navigation
            </p>

            <Navigation />
          </div>

          {/* SYSTEM STATUS AND SIGN OUT */}
          <div className="hidden shrink-0 border-t border-[#33465d] p-4 md:block">
            <div className="rounded-xl border border-[#33465d] bg-[#19283d] px-3 py-3">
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

          <header className="border-b border-[#33465d] bg-[#111e32] px-4 py-4 md:hidden">
            <OperationsBrand />
          </header>

          {/* PAGE CONTENT */}
          <section className="w-full px-4 pb-24 pt-6 sm:px-6 md:px-8 md:pb-10 md:pt-8 xl:px-10">
            {backLink && <WorkspaceBackLink {...backLink} />}
            <div className="mb-6 flex items-center justify-between gap-4 border-b border-[#33465d] pb-5 sm:gap-8">
              <div className="min-w-0 border-l-4 border-pbk-gold pl-3 sm:pl-4">
                <h1 className="text-2xl font-bold text-white sm:text-3xl">
                  {title}
                </h1>

                {description && (
                  <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[#b4c5db] sm:text-base">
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
