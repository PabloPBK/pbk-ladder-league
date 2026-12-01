
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { rosterWorkspace } from "@/lib/data/league-directory";

import { groups, NavIcon } from "./programs";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/admin") return pathname === "/admin";

  return pathname === href || pathname.startsWith(`${href}/`);
}

function activeGroup(pathname: string) {
  if (pathname === "/admin/club-rating" || pathname.startsWith("/admin/club-rating/")) return "club-rating";
  if (pathname.startsWith("/admin/programs/")) return pathname.split("/")[3];
  if (pathname === "/admin/revenue") return "administration";
  if (pathname === "/leagues" || pathname === rosterWorkspace || pathname === "/admin/leagues/new") return "league";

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

  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => setMobileOpen(false), [pathname]);
  function renderGroups() {
    return (frontDesk === false ? groups : groups.filter(g=>g.id==="league")).map(group=>{
      const href=group.id==="league"?"/leagues":group.id==="general"?"/":group.id==="club-rating"?"/admin/club-rating":group.id==="pb101"?"/admin/pb101":"/admin/programs/"+group.id;
      return <Link key={group.id} href={href} onClick={()=>setMobileOpen(false)} aria-current={currentGroup===group.id?"page":undefined} className={`mb-1 flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-pbk-gold ${currentGroup===group.id?"bg-[#19283d] text-[#ffdf00]":"text-[#b4c5db] hover:bg-[#19283d] hover:text-white"}`}><NavIcon name={group.icon}/><span className="flex-1">{group.id==="league"?"Leagues":group.id==="general"?"Operations Hub":group.label}</span><NavIcon name="right" small/></Link>;
    });
  }

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className="hidden flex-col md:flex"
      >
        {renderGroups()}
      </nav>

      <div className="fixed bottom-0 left-0 right-0 z-50 border-t border-[#33465d] bg-[#111e32] md:hidden">
        {mobileOpen && (
          <nav
            aria-label="Mobile navigation"
            className="max-h-[70vh] overflow-y-auto border-b border-[#33465d] p-3"
          >
            {renderGroups()}
          </nav>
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
