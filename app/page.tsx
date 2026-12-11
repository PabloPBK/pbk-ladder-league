
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { canUseStaffRoute, type StaffAccessContext } from "@/lib/data/staff-access-context";
import { NavIcon } from "@/components/navigation/programs";
import { AppLayout } from "@/components/layout/AppLayout";
import { useFrontDesk } from "@/components/auth/useFrontDesk";

type Department = {
  title: string;
  description: string;
  icon: string;
  href: string;
  color: string;
};

const departments: Department[] = [
  {
    title: "Leagues",
    description: "Players, scores, and standings.",
    icon: "trophy",
    color: "border-yellow-500/40",
    href: "/leagues",
  },
  {
    title: "Facility Operations",
    description: "Court scheduling and facility tools.",
    icon: "calendar",
    href: "/admin/programs/facility",
    color: "border-blue-500/40",
  },
  {
    title: "PB101+ Guest Journey",
    description: "Beginner guests and follow-ups.",
    icon: "graduation",
    href: "/admin/pb101",
    color: "border-green-500/40",
  },
  {
    title: "Player Management",
    description: "Player profiles and directory.",
    icon: "users",
    href: "/admin/programs/players",
    color: "border-purple-500/40",
  },
  {
    title: "Club Rating",
    description: "Ratings, renewals, and PodPlay.",
    icon: "chart",
    href: "/admin/club-rating",
    color: "border-orange-500/40",
  },
  {
    title: "Administration",
    description: "Staff and system administration.",
    icon: "settings",
    href: "/admin/programs/administration",
    color: "border-zinc-600",
  },
  {
    title: "Add an Event",
    description: "Tournaments, leagues, and social events.",
    icon: "calendar",
    href: "/admin/events",
    color: "border-yellow-400/70",
  },
  {
    title: "Circuit Management",
    description: "Manage ZZ2 and MiLP tournament circuits, results, standings and prize pools.",
    icon: "trophy",
    href: "/admin/circuit-management",
    color: "border-yellow-500/40",
  },
];

const dailyTasks = [
  { title: "Run League Night", href: "/admin", icon: "trophy" },
  { title: "Edit today’s schedule", href: "/admin/facility-schedule", icon: "calendar" },
  { title: "Register a PB101+ guest", href: "/admin/pb101/guests", icon: "user" },
  { title: "Post a public announcement", href: "/admin/facility-schedule/announcements", icon: "clipboard" },
];

export default function Home() {
  const frontDesk = useFrontDesk();
  const [facilityScope, setFacilityScope] = useState<StaffAccessContext | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/staff-management/session", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((session) => {
        if (session?.facilityAccessEnabled && !controller.signal.aborted) setFacilityScope(session.context);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const limited = facilityScope && !facilityScope.owner && !facilityScope.facilities?.includes("lynnwood");
  const forPoulsbo = limited && facilityScope.facilities?.includes("poulsbo");
  const hasTournaments = forPoulsbo && frontDesk !== true &&
    canUseStaffRoute(facilityScope, { modules: ["publishing"], level: "view" });
  const visibleDepartments = limited
    ? hasTournaments ? [{
        title: "Poulsbo Tournaments",
        description: "Find and manage tournaments at Pickleball Kingdom Poulsbo.",
        icon: "trophy",
        href: "/admin/events/tournaments",
        color: "border-yellow-500/40",
      }] : []
    : frontDesk === false ? departments.filter(({ href }) => href !== "/admin/circuit-management" ||
        canUseStaffRoute(facilityScope, { modules: ["publishing"], level: "view" })) : departments.slice(0, 1);
  return (
    <AppLayout
      title="PBK Northwest"
      description="Your central hub for Pickleball Kingdom daily operations."
    >
      <div className="space-y-5">
        <section className="rounded-2xl border border-yellow-500/30 bg-gradient-to-r from-yellow-500/10 to-transparent p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-yellow-400">
            PICKLEBALL KINGDOM
          </p>

          <h2 className="mt-2 text-3xl font-black text-white">
            Operations Hub
          </h2>

          <p className="mt-2 text-sm text-zinc-400">
            {limited && !visibleDepartments.length
              ? "Ask the Operations Hub owner to verify your facility and module access."
              : frontDesk ? "Open Leagues to run a session." : "Select a department to access your tools."}
          </p>
        </section>

        {frontDesk === false && !limited && (
          <section aria-labelledby="daily-tasks" className="space-y-3">
            <h2 id="daily-tasks" className="text-lg font-bold">Common tasks</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {dailyTasks.map(({ title, href, icon }) => (
                <li key={href}>
                  <Link href={href} prefetch={false}
                    className="flex h-full min-h-12 items-center gap-3 rounded-xl border border-pbk-line bg-pbk-panel p-3 text-sm font-bold hover:border-pbk-gold hover:text-pbk-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold">
                    <span className="text-pbk-gold"><NavIcon name={icon} small /></span>
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {visibleDepartments.length > 0 && <section aria-labelledby="departments" className="space-y-3">
          <h2 id="departments" className="text-lg font-bold">Departments</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {visibleDepartments.map((department) => (
              <Link key={department.href} href={department.href} prefetch={false}
                className={`group flex min-h-[130px] flex-col rounded-xl border ${department.color} bg-zinc-900/70 p-4 transition hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pbk-gold`}>
                <span className="text-pbk-muted"><NavIcon name={department.icon} /></span>
                <h3 className="mt-3 font-bold text-white group-hover:text-pbk-gold">{department.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-pbk-muted">{department.description}</p>
              </Link>
            ))}
          </div>
        </section>}
      </div>
    </AppLayout>
  );
}
