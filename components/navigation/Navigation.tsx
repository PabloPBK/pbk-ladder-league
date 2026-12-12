
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { useStaffUnread } from "@/components/auth/useStaffUnread";
import { canShowOperationsShortcut, circuitWorkspace, eventWorkspace } from "@/lib/data/operations-navigation";
import { rosterWorkspace } from "@/lib/data/league-directory";

const iconPaths: Record<string, string> = {"home":"M3 10l9-7 9 7v11h-6v-7H9v7H3z","trophy":"M8 3h8v7a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 14v5 M8 21h8","settings":"M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M5 19l2-2 M17 7l2-2","users":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8","activity":"M2 12h5l3-8 4 16 3-8h5","monitor":"M3 4h18v13H3z M12 17v4 M8 21h8","trend":"M3 17l6-6 4 4 8-10 M15 5h6v6","book":"M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3z M12 6v15","calendar":"M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18","calendar-plus":"M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18 M9 15.5h6 M12 12.5v6","palette":"M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4h-1a2 2 0 0 1 0-4h4a4 4 0 0 0 4-4c0-3-4-6-9-6z M7 9h.01 M11 6h.01 M16 7h.01 M6 14h.01","clipboard":"M8 5H4v16h16V5h-4 M8 3h8v4H8z M8 12h8 M8 16h8","graduation":"M2 9l10-5 10 5-10 5z M6 11v6q6 5 12 0v-6 M22 9v7","chart":"M3 3v18h18 M7 17v-5 M12 17V8 M17 17V4","user":"M4 21v-2a8 8 0 0 1 16 0v2 M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8","mail":"M3 5h18v14H3z M3 6l9 7 9-7","star":"M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z","clock":"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20 M12 6v6l4 2","refresh":"M20 8a8 8 0 0 0-14-3L3 8 M3 3v5h5 M4 16a8 8 0 0 0 14 3l3-3 M21 21v-5h-5","menu":"M3 6h18 M3 12h18 M3 18h18","close":"M6 6l12 12 M18 6L6 18","down":"M6 9l6 6 6-6","right":"M9 6l6 6-6 6"};

function NavIcon({ name, small = false }: { name: string; small?: boolean }) {
  return <svg aria-hidden="true" className={small ? "h-4 w-4 shrink-0" : "h-[22px] w-[22px] shrink-0"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={iconPaths[name] ?? iconPaths.home} /></svg>;
}

type NavLink = {
  href: string;
  label: string;
  icon: string;
};

type NavGroup = {
  id: string;
  label: string;
  icon: string;
  links: NavLink[];
  href?: string;
};

const groups: NavGroup[] = [
  { id: "general", label: "Operations Hub", icon: "home", href: "/", links: [] },
  { id: "communications", label: "Staff Communications", icon: "mail", href: "/admin/staff-communications", links: [] },
  {
    id: "league",
    label: "League Management",
    icon: "trophy",
    links: [],
  },
  {
    id: "facility",
    label: "Facility Operations",
    icon: "calendar",
    links: [
      {
        href: "/admin/facility-schedule",
        label: "Daily Schedule Manager",
        icon: "calendar",
      },
      {
        href: "/admin/facility-schedule/colors",
        label: "Wristband Colors",
        icon: "palette",
      },
      {
        href: "/admin/open-play-no-shows",
        label: "Open-play no-shows",
        icon: "clipboard",
      },
      {
        href: "/admin/tv-manager",
        label: "TV Display Manager",
        icon: "monitor",
      },
    ],
  },
  {
    id: "pb101",
    label: "PB101+ Guest Journey",
    icon: "graduation",
    links: [
      {
        href: "/admin/pb101",
        label: "PB101+ Dashboard",
        icon: "chart",
      },
      {
        href: "/admin/pb101/guests",
        label: "Guest Registration",
        icon: "user",
      },
      {
        href: "/admin/pb101/attendance",
        label: "Daily Attendance",
        icon: "calendar",
      },
      {
        href: "/admin/pb101/emails",
        label: "Automated Emails",
        icon: "mail",
      },
      {
        href: "/admin/pb101/reports",
        label: "Reports",
        icon: "trend",
      },
    ],
  },
  {
    id: "players",
    label: "Player Management",
    icon: "users",
    links: [
      {
        href: "/admin/player-directory",
        label: "Player Directory",
        icon: "clipboard",
      },
    ],
  },
  {
    id: "club-rating",
    label: "Club Rating",
    icon: "chart",
    links: [
      {
        href: "/admin/club-rating/players",
        label: "Player Ratings",
        icon: "star",
      },
      {
        href: "/admin/club-rating/overdue",
        label: "Overdue Players",
        icon: "clock",
      },
      {
        href: "/admin/club-rating/restorations",
        label: "PodPlay Restorations",
        icon: "refresh",
      },
    ],
  },
  { id: "events", ...eventWorkspace, links: [] },
  { id: "circuits", ...circuitWorkspace, links: [] },
  {
    id: "administration",
    label: "Administration",
    icon: "settings",
    links: [
      {
        href: "/admin",
        label: "Admin Dashboard",
        icon: "settings",
      },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/admin") return pathname === "/admin";

  return pathname === href || pathname.startsWith(`${href}/`);
}

function activeGroup(pathname: string) {
  if (pathname === "/admin/revenue") return "administration";
  if (pathname === "/leagues" || pathname === "/admin" || pathname === rosterWorkspace || pathname === "/admin/leagues/new") return "league";

  const direct = groups.find(({ href }) => href && isActive(pathname, href));
  if (direct) return direct.id;

  const matches = groups.flatMap((group) =>
    group.links
      .filter((link) => isActive(pathname, link.href))
      .map((link) => ({
        id: group.id,
        length: link.href.length,
      })),
  );

  matches.sort((a, b) => b.length - a.length);

  return matches[0]?.id ?? "general";
}

export function Navigation() {
  const pathname = usePathname();
  const currentGroup = activeGroup(pathname);
  const frontDesk = useFrontDesk();
  const session = useOperationsStaffSession(frontDesk === false);
  const unread = useStaffUnread();

  const [expanded, setExpanded] = useState<string[]>([currentGroup]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [revenueAllowed, setRevenueAllowed] = useState(false);
  const [navigationPath, setNavigationPath] = useState(pathname);
  const administrationOpen = expanded.includes("administration");

  if (navigationPath !== pathname) {
    setNavigationPath(pathname);
    if (!expanded.includes(currentGroup)) setExpanded([...expanded, currentGroup]);
    setMobileOpen(false);
  }

  useEffect(() => {
    if (!administrationOpen || frontDesk !== false) return;
    const abort = new AbortController();
    void fetch("/api/league-revenue/access", { cache: "no-store", signal: abort.signal })
      .then((response) => {
        if (!abort.signal.aborted) setRevenueAllowed(response.ok);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [administrationOpen, frontDesk]);

  function toggleGroup(id: string) {
    setExpanded((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );
  }

  const currentLink = "bg-pbk-blue text-white";
  const idleLink = "text-[#b4c5db] hover:bg-[#19283d] hover:text-white";
  const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold";

  function renderGroups(viewport: "desktop" | "mobile") {
    return groups.filter(({ id }) => id === "communications" ? unread?.available : frontDesk === false || id === "league").map((group) => {
      if (group.id === "league") return (
        <Link key={group.id} href="/leagues" onClick={() => setMobileOpen(false)}
          aria-current={pathname === "/leagues" ? "page" : undefined}
          className={`mb-2 flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold ${focusRing} ${currentGroup === group.id ? currentLink : idleLink}`}>
          <NavIcon name={group.icon} />
          Leagues
        </Link>
      );
      const selected = currentGroup === group.id;
      if (group.href) {
        if (group.id !== "general" && group.id !== "communications" && !canShowOperationsShortcut(session, group.href)) return null;
        return (
          <Link key={group.id} href={group.href} prefetch={false} onClick={() => setMobileOpen(false)}
            aria-current={selected ? "page" : undefined}
            className={`mb-1 flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-bold transition ${focusRing} ${selected ? currentLink : idleLink}`}>
            <NavIcon name={group.icon} />
            {group.label}
            {group.id === "communications" && !!unread?.count && <span aria-label={`${unread.count} unread`}
              className="ml-auto rounded-full bg-pbk-gold px-2 py-0.5 text-xs font-bold text-pbk-ink">{unread.count}</span>}
          </Link>
        );
      }
      const open = expanded.includes(group.id);

      return (
        <div key={group.id} className="mb-1">
          <button
            type="button"
            onClick={() => toggleGroup(group.id)}
            aria-expanded={open}
            aria-controls={`nav-${viewport}-group-${group.id}`}
            className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-3 text-left text-sm font-bold transition ${focusRing} ${
              selected
                ? "bg-[#19283d] text-[#ffdf00]"
                : idleLink
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <NavIcon name={group.icon} />
              <span>{group.label}</span>
            </span>

            <span aria-hidden="true" className="text-xs text-[#b4c5db]">
              <NavIcon name={open ? "down" : "right"} small />
            </span>
          </button>

          {open && (
            <div
              id={`nav-${viewport}-group-${group.id}`}
              className="mt-1 space-y-1 pl-2"
            >
              {group.id === "administration" && revenueAllowed && (
                <Link href="/admin/revenue" aria-current={pathname === "/admin/revenue" ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`block rounded-lg px-3 py-2.5 text-sm font-medium ${focusRing} ${pathname === "/admin/revenue" ? currentLink : idleLink}`}>
                  Revenue Details
                </Link>
              )}
              {group.links.map((link) => {
                const active = isActive(pathname, link.href);

                return (
                  <Link
                    key={`${group.id}-${link.href}`}
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition ${focusRing} ${active ? currentLink : idleLink}`}
                  >
                    <NavIcon name={link.icon} small />
                    <span>{link.label}</span>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      );
    });
  }

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className="hidden flex-col md:flex"
      >
        {renderGroups("desktop")}
      </nav>

      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#33465d] bg-[#111e32] md:hidden">
        {mobileOpen && (
          <>
            <nav id="mobile-operations-navigation" aria-label="Mobile navigation"
              className="max-h-[min(70dvh,calc(100dvh_-_8rem))] overflow-y-auto border-b border-[#33465d] p-3">
              {renderGroups("mobile")}
            </nav>
            <div className="border-b border-[#33465d] px-4 pb-3">
              <SignOutButton />
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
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
