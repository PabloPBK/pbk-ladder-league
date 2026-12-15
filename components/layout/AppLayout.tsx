
import type { ReactNode } from "react";

import { OperationsShell } from "./OperationsShell";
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
    <OperationsShell>
      <section className="w-full px-4 pb-8 pt-6 sm:px-6 md:px-8 md:pb-10 md:pt-8 xl:px-10">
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
    </OperationsShell>
  );
}
