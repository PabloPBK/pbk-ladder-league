
"use client";

import Link from "next/link";
import { NavIcon } from "@/components/navigation/programs";
import { AppLayout } from "@/components/layout/AppLayout";
import { useFrontDesk } from "@/components/auth/useFrontDesk";

type Department = {
  title: string;
  description: string;
  icon: string;
  href?: string;
  color: string;
  comingSoon?: boolean;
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
    title: "Team Communication",
    description: "Staff messaging and announcements.",
    icon: "mail",
    color: "border-cyan-500/30",
    comingSoon: true,
  },
  {
    title: "Facility Maintenance",
    description: "Repairs, inspections, and work orders.",
    icon: "settings",
    color: "border-red-500/30",
    comingSoon: true,
  },
];

export default function Home() {
  const frontDesk = useFrontDesk();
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
            {frontDesk ? "Open Leagues to run a session." : "Select a department to access your tools."}
          </p>
        </section>

        <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(frontDesk === false ? departments : departments.slice(0, 1)).map((department) => (
            <div
              key={department.title}
              className={`flex min-h-[150px] flex-col rounded-xl border ${department.color} bg-zinc-900/70 p-4 transition ${
                department.comingSoon
                  ? "opacity-65"
                  : "hover:bg-zinc-900"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-[#b4c5db]">
                  <NavIcon name={department.icon} />
                </span>

                {department.comingSoon && (
                  <span className="rounded-full border border-zinc-600 bg-zinc-800 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                    Coming Soon
                  </span>
                )}
              </div>

              {department.href ? (
                <Link
                  href={department.href}
                  className="group mt-3 block"
                >
                  <h3 className="text-base font-bold text-white group-hover:text-yellow-400">
                    {department.title}
                  </h3>

                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {department.description}
                  </p>

                  <span className="mt-2 inline-block text-xs font-semibold text-yellow-400">
                    Open Department →
                  </span>
                </Link>
              ) : (
                <div className="mt-3">
                  <h3 className="text-base font-bold text-white">
                    {department.title}
                  </h3>

                  <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                    {department.description}
                  </p>

                  {department.comingSoon && (
                    <span className="mt-2 inline-block text-xs font-semibold text-zinc-500">
                      Coming Soon
                    </span>
                  )}
                </div>
              )}

            </div>
          ))}
        </section>

        <p className="text-center text-xs text-zinc-500">
          PBK Operations • Northwest
        </p>
      </div>
    </AppLayout>
  );
}
