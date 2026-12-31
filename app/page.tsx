
"use client";

import Link from "next/link";
import { staffLocationLoginPath } from "@/lib/data/staff-login";
import { ratingClubsForStaff } from "@/lib/data/club-rating-workspace";
import { locationLink, canShowOperationsShortcut, circuitWorkspace, eventWorkspace } from "@/lib/data/operations-navigation";
import { giftCertificatePath } from "@/lib/data/gift-certificates";
import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { NavIcon } from "@/components/navigation/programs";
import { AppLayout } from "@/components/layout/AppLayout";
import { useStaffUnread } from "@/components/auth/useStaffUnread";
import { StaffInboxNotice } from "@/components/navigation/StaffInboxNotice";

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
    title: "Training Center",
    description: "Watch assigned videos and track completion.",
    icon: "clipboard",
    href: "/admin/training",
    color: "border-emerald-500/40",
  },
  {
    title: "Staff Communications",
    description: "Staff messages and acknowledgments.",
    icon: "mail",
    href: "/admin/staff-communications",
    color: "border-cyan-500/40",
  },
  {
    title: "Facility Operations",
    description: "Tools for your club’s daily operations.",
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
    title: eventWorkspace.label,
    description: "Tournaments, leagues, and social events.",
    icon: "calendar",
    href: eventWorkspace.href,
    color: "border-yellow-400/70",
  },
  {
    title: circuitWorkspace.label,
    description: "Manage ZZ2 and MiLP tournament circuits, results, standings and prize pools.",
    icon: circuitWorkspace.icon,
    href: circuitWorkspace.href,
    color: "border-yellow-500/40",
  },
];

const dailyTasks = [
  { title: "Gift Certificates", href: giftCertificatePath, icon: "gift" },
  { title: "Run League Night", href: "/admin", icon: "trophy" },
  { title: "Edit today’s schedule", href: "/admin/facility-schedule", icon: "calendar" },
  { title: "Register a PB101+ guest", href: "/admin/pb101/guests", icon: "user" },
  { title: "Post a public announcement", href: "/admin/facility-schedule/announcements", icon: "clipboard" },
  { title: "Open-play no-shows", href: "/admin/open-play-no-shows", icon: "clipboard" },
];

export default function Home() {
  const session = useOperationsStaffSession();
  const inbox = useStaffUnread();
  const poulsboOnly = session?.activeFacility === "poulsbo";
  const locations = session?.facilityAccessEnabled && session.context ? ratingClubsForStaff(session.context) : [];
  const facility = poulsboOnly ? "Poulsbo" : "Lynnwood";
  const visibleDepartments = departments.map(item => locationLink(item, poulsboOnly)).filter(({ href }) =>
    href === "/admin/training" ? session?.activeStaffSession : href === "/admin/staff-communications" ? inbox?.available : canShowOperationsShortcut(session, href)
  ).map(department => poulsboOnly && department.href === eventWorkspace.href ? {
    ...department, title: "Poulsbo Tournaments", href: "/admin/events/tournaments",
    description: "Find and manage tournaments at Pickleball Kingdom Poulsbo.",
  } : department);
  if (session?.staffManagement && session.activeFacility) {
    visibleDepartments.unshift({
      title: "Staff Management", description: "Manage " + facility + " staff, invitations and access.",
      href: "/admin/staff-management?facility=" + session.activeFacility,
      icon: "users", color: "border-yellow-400/70",
    });
  }
  const visibleTasks = dailyTasks.map(item => locationLink(item, poulsboOnly)).filter(({ href }) =>
    (!session?.frontDesk || href === giftCertificatePath) &&
    canShowOperationsShortcut(session, href, "POST")
  );

  return (
    <AppLayout
      title="PBK Northwest"
      description="Your central hub for Pickleball Kingdom daily operations."
    >
      <div className="space-y-5">
        <StaffInboxNotice />
        <section className="rounded-2xl border border-yellow-500/30 bg-gradient-to-r from-yellow-500/10 to-transparent p-5 sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-yellow-400">
            PICKLEBALL KINGDOM
          </p>

          <h2 className="mt-2 text-3xl font-black text-white">
            {session?.activeFacility ? facility + " Operations Hub" : "Operations Hub"}
          </h2>

          {locations.length > 1 && <nav aria-label="Switch facility" className="mt-4 flex flex-wrap gap-2">
            {locations.map(code => <a key={code} href={staffLocationLoginPath(code)}
              aria-current={code === session?.activeFacility ? "page" : undefined}
              className="rounded-lg border border-pbk-line px-4 py-2 font-bold capitalize text-white aria-[current=page]:bg-pbk-gold aria-[current=page]:text-pbk-ink">{code}</a>)}
          </nav>}
          <p className="mt-2 text-sm text-zinc-400">
            {visibleDepartments.length ? "Select a department to access your tools."
              : session ? "No departments are available to this account."
                : "Checking access…"}
          </p>
        </section>

        {visibleTasks.length > 0 && (
          <section aria-labelledby="daily-tasks" className="space-y-3">
            <h2 id="daily-tasks" className="text-lg font-bold">Common tasks</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {visibleTasks.map(({ title, href, icon }) => (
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
