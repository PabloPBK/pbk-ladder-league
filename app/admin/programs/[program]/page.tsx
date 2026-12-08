"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";
import { canUseStaffRoute, type StaffAccessContext } from "@/lib/data/staff-access-context";
import { staffRouteRule } from "@/lib/data/staff-route-access";
import { groups } from "@/components/navigation/programs";

const overviews: Record<string, { title: string; description: string }> = {
  facility: {
    title: "Facility Operations Dashboard",
    description: "Manage the daily schedule, public announcements, wristband colors, open-play attendance, and club displays.",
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

const facilityAdminTools = new Map([
  ["/admin/open-play-no-shows", "open_play"],
  ["/admin/tv-manager", "tv"],
]);

const descriptions: Record<string, string> = {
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
  const frontDesk = useFrontDesk();
  const [context, setContext] = useState<StaffAccessContext | null>(null);
  const [facilityAccess, setFacilityAccess] = useState<string[]>([]);
  const [showStaffManagement, setShowStaffManagement] = useState(false);
  const [access, setAccess] = useState<{ program: string; allowed: boolean } | null>(null);

  useEffect(() => {
    if (frontDesk !== false) return;
    const controller = new AbortController();
    const options = { cache: "no-store" as const, signal: controller.signal };
    fetch("/api/staff-management/session", options)
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (data && !controller.signal.aborted) setContext(data.context); })
      .catch(() => {});
    if (program === "facility") {
      Promise.all(Array.from(facilityAdminTools.values(), async (module) => ({
        module,
        allowed: (await fetch("/api/facility-operations/access?module=" + module, options)).ok,
      }))).then((results) => {
        if (!controller.signal.aborted) setFacilityAccess(results.filter(({ allowed }) => allowed).map(({ module }) => module));
      }).catch(() => {});
    }
    if (program === "administration") {
      fetch("/api/league-revenue/access", options)
        .then((response) => { if (!controller.signal.aborted) setAccess({ program, allowed: response.ok }); })
        .catch(() => {});
      fetch("/api/staff-management/access", { cache: "no-store", signal: controller.signal })
        .then((response) => {
          if (!controller.signal.aborted) setShowStaffManagement(response.ok);
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [frontDesk, program]);

  const group = groups.find(({ id }) => id === program);
  const overview = Object.hasOwn(overviews, program) ? overviews[program] : undefined;
  const hasAccess = access?.program === program && access.allowed;
  const links = (group?.links ?? []).filter(({ href }) => {
    const tool = facilityAdminTools.get(href);
    if (tool) return facilityAccess.includes(tool);
    return !context?.managed || canUseStaffRoute(context, staffRouteRule(href, "GET"));
  });
  const showRevenue = program === "administration" && hasAccess;
  const description = program === "facility" && facilityAccess.length === 0
    ? "Manage the daily schedule, public announcements, and wristband colors."
    : overview?.description;

  return (
    <AppLayout title={group?.label ?? "Programs"} backLink={{ href: "/", label: "Operations Hub" }}>
      {frontDesk !== false ? (
        <p role="status" className="text-sm text-zinc-300">
          {frontDesk ? "Access restricted." : "Checking access…"}
        </p>
      ) : !group ? (
        <p className="text-sm text-zinc-300">Program not found.</p>
      ) : (
        <div className="mx-auto max-w-6xl space-y-8">
          {overview && <ProgramOverview title={overview.title}>{description}</ProgramOverview>}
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
