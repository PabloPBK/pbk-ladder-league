
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { StaffSidebarProfile } from "@/components/navigation/StaffSidebarProfile";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { useStaffUnread } from "@/components/auth/useStaffUnread";
import { locationLink, canShowOperationsShortcut, circuitWorkspace, eventWorkspace } from "@/lib/data/operations-navigation";
import { rosterWorkspace } from "@/lib/data/league-directory";
import { communicationsPath } from "@/lib/data/staff-communications";

const iconPaths: Record<string, string> = {"home":"M3 10l9-7 9 7v11h-6v-7H9v7H3z","trophy":"M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8","settings":"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2","users":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8","activity":"M2 12h5l3-8 4 16 3-8h5","monitor":"M3 4h18v13H3z M12 17v4 M8 21h8","trend":"M3 17l6-6 4 4 8-10 M15 5h6v6","book":"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15","calendar":"M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18","calendar-plus":"M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18 M9 15.5h6 M12 12.5v6","palette":"M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6z M7 9h.01 M11 6h.01 M16 7h.01 M6 14h.01","clipboard":"M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 12h8 M8 16h8","graduation":"M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7","chart":"M3 3v18h18 M7 17v-5 M12 17V8 M17 17V4","user":"M4 21v-2a8 8 0 0 1 16 0v2 M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8","mail":"M3 5h18v14H3z M3 6l9 7 9-7","star":"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z","clock":"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2","refresh":"M20 8a8 8 0 0 0-14-3L3 8 M3 3v5h5 M4 16a8 8 0 0 0 14 3l3-3 M21 21v-5h-5","menu":"M3 6h18 M3 12h18 M3 18h18","close":"M6 6l12 12 M18 6L6 18","down":"M6 9l6 6 6-6","right":"M9 6l6 6-6 6"};

function NavIcon({ name, small = false }: { name: string; small?: boolean }) {
  return <svg aria-hidden="true" className={small ? "h-4 w-4 shrink-0" : "h-[22px] w-[22px] shrink-0"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name] ?? iconPaths.home} /></svg>;
}

type NavLink = {
  href: string;
  label: string;
  icon: string;
  sections?: readonly string[];
};

const links: NavLink[] = [
  { href: "/", label: "Operations Hub", icon: "home" },
  { href: communicationsPath, label: "Staff Communications", icon: "mail" },
  { href: "/leagues", label: "Leagues", icon: "trophy", sections: ["/admin", "/admin/leagues", "/history", "/stats", rosterWorkspace] },
  {
    href: "/admin/programs/facility", label: "Facility Operations", icon: "calendar",
    sections: ["/admin/gift-certificates", "/admin/facility-schedule", "/admin/open-play-no-shows", "/admin/tv-manager"],
  },
  { href: "/admin/pb101", label: "PB101+ Guest Journey", icon: "graduation" },
  { href: "/admin/programs/players", label: "Player Management", icon: "users", sections: ["/admin/player-directory", "/admin/players", "/players"] },
  { href: "/admin/club-rating", label: "Club Rating", icon: "chart" },
  eventWorkspace,
  circuitWorkspace,
  {
    href: "/admin/programs/administration", label: "Administration", icon: "settings",
    sections: ["/admin/revenue", "/admin/staff-management"],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/" || href === "/admin") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Navigation({ leaveConfirmation }: { leaveConfirmation?: string }) {
  const pathname = usePathname();
  const session = useOperationsStaffSession();
  const unread = useStaffUnread();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navigationPath, setNavigationPath] = useState(pathname);

  if (navigationPath !== pathname) {
    setNavigationPath(pathname);
    setMobileOpen(false);
  }

  const hubLinks: NavLink[] = session?.activeFacility === "poulsbo"
    ? [...links, { href: "/admin/staff-management", label: "Staff Management", icon: "users" }]
    : links;
  const visibleLinks = hubLinks.map(item => locationLink(item, session?.activeFacility === "poulsbo")).filter(({ href }) =>
    href === communicationsPath ? unread?.available : canShowOperationsShortcut(session, href));
  const profile = session?.profile;
  const activeLink = visibleLinks.find(({ href, sections }) =>
    isActive(pathname, href) || sections?.some(section => isActive(pathname, section)));

  function handleNavigation(event: { preventDefault(): void }) {
    if (leaveConfirmation && !window.confirm(leaveConfirmation)) event.preventDefault();
    else setMobileOpen(false);
  }

  function renderLinks() {
    return visibleLinks.map(({ href, label, icon }) => {
      const selected = activeLink?.href === href;
      return (
        <Link key={href} href={href === "/admin/staff-management" ? href + "?facility=poulsbo" : href} prefetch={false} onNavigate={handleNavigation}
          aria-current={selected ? (pathname === href ? "page" : "location") : undefined}
          className={`mb-1 flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold ${selected ? "bg-pbk-blue text-white" : "text-[#b4c5db] hover:bg-[#19283d] hover:text-white"}`}>
          <NavIcon name={icon} />
          {label}
          {href === communicationsPath && !!unread?.count && <span aria-label={`${unread.count} unread`}
            className="ml-auto rounded-full bg-pbk-gold px-2 py-0.5 text-xs font-bold text-pbk-ink">{unread.count}</span>}
        </Link>
      );
    });
  }

  return (
    <>
      <div className="hidden min-h-0 flex-1 overflow-y-auto p-3 [scrollbar-color:#33465d_#111e32] [scrollbar-width:thin] md:block">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-[#b4c5db]">
          Navigation
        </p>
        <nav aria-label="Primary navigation" className="flex flex-col">{renderLinks()}</nav>
      </div>

      <div className="hidden shrink-0 space-y-2 border-t border-[#33465d] p-4 md:block">
        {profile && <StaffSidebarProfile profile={profile} />}
        <div className="rounded-xl border border-[#33465d] bg-[#19283d] px-3 py-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-green-400" />
            <p className="text-xs font-semibold text-zinc-300">Operations system ready</p>
          </div>
          <SignOutButton />
        </div>
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-50 flex max-h-dvh flex-col border-t border-[#33465d] bg-[#111e32] md:hidden">
        {mobileOpen && (
          <>
            <nav id="mobile-operations-navigation" aria-label="Mobile navigation"
              className="min-h-0 max-h-[70dvh] overflow-y-auto border-b border-[#33465d] p-3">
              {renderLinks()}
            </nav>
            <div className="shrink-0 border-b border-[#33465d] px-4 py-3">
              {profile && <StaffSidebarProfile profile={profile} />}
              <SignOutButton />
            </div>
          </>
        )}

        <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-3">
          <Link
            href="/"
            onNavigate={handleNavigation}
            className="flex items-center gap-2 text-sm font-bold text-[#ffdf00]"
          >
            <NavIcon name="home" small /> Home
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((previous) => !previous)}
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? "mobile-operations-navigation" : undefined}
            aria-label={
              mobileOpen
                ? "Close navigation menu"
                : "Open navigation menu"
            }
            className="flex items-center gap-2 rounded-lg bg-pbk-gold px-5 py-2 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold"
          >
            <NavIcon name={mobileOpen ? "close" : "menu"} small /> {mobileOpen ? "Close" : "Menu"}
          </button>
        </div>
      </div>
    </>
  );
}
