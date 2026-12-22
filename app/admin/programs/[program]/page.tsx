"use client";

import { useParams } from "next/navigation";
import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";
import { canShowOperationsShortcut } from "@/lib/data/operations-navigation";
import { groups } from "@/components/navigation/programs";

const overviews: Record<string, { title: string; description: string }> = {
  facility: {
    title: "Facility Operations Dashboard",
    description: "Open the facility tools available to your account.",
  },
  players: {
    title: "Player Management Dashboard",
    description: "Find player profiles and manage the club’s player directory.",
  },
  administration: {
    title: "Administration Dashboard",
    description: "Open the administrative tools available to your account.",
  },
};

const descriptions: Record<string, string> = {
  "/admin/gift-certificates": "Create and print gift certificates from PodPlay receipts.",
  "/admin/facility-schedule": "Build and update the club’s daily schedule.",
  "/admin/facility-schedule/announcements": "Post important information on the members and guests schedule.",
  "/admin/facility-schedule/colors": "Manage the wristband colors used for club activities.",
  "/admin/open-play-no-shows": "Review open-play attendance and record no-shows.",
  "/admin/tv-manager": "Assign presentations to club TVs and refresh displays.",
  "/admin/player-directory": "Look up players and open their profiles.",
  "/admin": "Open session backups and start or resume League Night.",
  "/admin/revenue": "Review league revenue and saved financial reports.",
};

export default function ProgramPage() {
  const { program } = useParams<{ program: string }>();
  const session = useOperationsStaffSession();
  const group = groups.find(({ id }) => id === program);
  const overview = Object.hasOwn(overviews, program) ? overviews[program] : undefined;
  const allowed = canShowOperationsShortcut(session, "/admin/programs/" + program);
  const links = (group?.links ?? []).filter(({ href }) => canShowOperationsShortcut(session, href));
  const showStaffManagement = program === "administration" && canShowOperationsShortcut(session, "/admin/staff-management");
  const showRevenue = program === "administration" && canShowOperationsShortcut(session, "/admin/revenue");

  return (
    <AppLayout title={allowed ? group?.label ?? "Programs" : "Programs"} backLink={{ href: "/", label: "Operations Hub" }}>
      {!session || !allowed ? (
        <p role="status" className="text-sm text-zinc-300">{session ? "Access restricted." : "Checking access…"}</p>
      ) : !group || !overview ? (
        <p className="text-sm text-zinc-300">Program not found.</p>
      ) : (
        <div className="mx-auto max-w-6xl space-y-8">
          <ProgramOverview title={overview.title}>{overview.description}</ProgramOverview>
          <ProgramCardGrid>
            {links.map(({ href, label, icon }) => (
              <ProgramCard key={href} href={href} title={label} icon={icon} description={descriptions[href]} />
            ))}
            {program === "administration" && showStaffManagement && (
              <ProgramCard href="/admin/staff-management" title="Staff & Access Management" icon="users"
                description="Manage staff accounts, roles, and module permissions." />
            )}
            {showRevenue && (
              <ProgramCard href="/admin/revenue" title="Revenue Details" icon="chart" description={descriptions["/admin/revenue"]} />
            )}
          </ProgramCardGrid>
        </div>
      )}
    </AppLayout>
  );
}
