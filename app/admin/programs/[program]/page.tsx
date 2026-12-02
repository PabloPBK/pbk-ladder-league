"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";
import { groups } from "@/components/navigation/programs";

const overviews: Record<string, { title: string; description: string }> = {
  facility: {
    title: "Facility Operations Dashboard",
    description: "Manage the daily schedule, wristband colors, open-play attendance, and club displays.",
  },
  players: {
    title: "Player Management Dashboard",
    description: "Find player profiles and manage the club’s player directory.",
  },
  administration: {
    title: "Administration Dashboard",
    description: "Open league administration and review revenue details when available to your account.",
  },
};

const descriptions: Record<string, string> = {
  "/admin/facility-schedule": "Build and update the club’s daily schedule.",
  "/admin/facility-schedule/colors": "Manage the wristband colors used for club activities.",
  "/admin/open-play-no-shows": "Review open-play attendance and record no-shows.",
  "/admin/tv-manager": "Assign presentations to club TVs and refresh displays.",
  "/admin/player-directory": "Look up players and open their profiles.",
  "/admin": "Open session backups and start or resume League Night.",
  "/admin/revenue": "Review league revenue and saved financial reports.",
};

export default function ProgramPage() {
  const { program } = useParams<{ program: string }>();
  const frontDesk = useFrontDesk();
  const [revenue, setRevenue] = useState(false);

  useEffect(() => {
    if (frontDesk !== false || program !== "administration") return;
    const controller = new AbortController();
    fetch("/api/league-revenue/access", { cache: "no-store", signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setRevenue(response.ok);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [frontDesk, program]);

  const group = groups.find(({ id }) => id === program);
  const overview = Object.hasOwn(overviews, program) ? overviews[program] : undefined;
  const links = group?.links ?? [];
  const showRevenue = program === "administration" && revenue;

  return (
    <AppLayout title={group?.label ?? "Programs"}>
      {frontDesk !== false ? (
        <p role="status" className="text-sm text-zinc-300">
          {frontDesk ? "Access restricted." : "Checking access…"}
        </p>
      ) : !group ? (
        <p className="text-sm text-zinc-300">Program not found.</p>
      ) : (
        <div className="mx-auto max-w-6xl space-y-8">
          {overview && <ProgramOverview title={overview.title}>{overview.description}</ProgramOverview>}
          <ProgramCardGrid>
            {links.map(({ href, label, icon }) => (
              <ProgramCard key={href} href={href} title={label} icon={icon} description={descriptions[href]} />
            ))}
            {showRevenue && (
              <ProgramCard href="/admin/revenue" title="Revenue Details" icon="chart" description={descriptions["/admin/revenue"]} />
            )}
          </ProgramCardGrid>
        </div>
      )}
    </AppLayout>
  );
}
