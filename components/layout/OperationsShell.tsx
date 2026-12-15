import type { ReactNode } from "react";
import Link from "next/link";
import { Navigation } from "@/components/navigation/Navigation";

function OperationsBrand() {
  return (
    <Link href="/" aria-label="Pickleball Kingdom Northwest Operations Hub"
      className="group flex w-fit items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pbk-gold md:block">
      <span className="block text-sm font-bold leading-tight text-[#b4c5db] group-hover:text-pbk-gold">
        PBK Northwest
      </span>
    </Link>
  );
}

export function OperationsShell({ children, leaveConfirmation }: { children: ReactNode; leaveConfirmation?: string }) {
  return (
    <main className="pbk-operations min-h-screen bg-[#0f1726] text-white">
      <div className="grid min-h-screen md:grid-cols-[230px_minmax(0,1fr)]">
        <aside className="contents md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-[#33465d] md:bg-[#111e32]">
          <div className="hidden shrink-0 border-b border-[#33465d] p-5 md:block"><OperationsBrand /></div>
          <Navigation leaveConfirmation={leaveConfirmation} />
        </aside>
        <div className="min-w-0 pb-16 md:pb-0">
          <header className="border-b border-[#33465d] bg-[#111e32] px-4 py-4 md:hidden">
            <OperationsBrand />
          </header>
          {children}
        </div>
      </div>
    </main>
  );
}
