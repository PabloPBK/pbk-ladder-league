import { canUseFacilityWorkspace, staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { readStaffAccessContext } from "@/lib/server/require-auth";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";

const eventTypes = [
  {
    title: "Tournaments",
    description: "Create tournaments for ZZ2 Pickleball and PBK Northwest.",
    icon: "trophy",
    href: "/admin/events/tournaments",
  },
  {
    title: "Leagues",
    description: "Create leagues and recurring competitions.",
    icon: "activity",
    href: "/admin/events/leagues",
  },
  {
    title: "Social Events",
    description: "Organize community and social activities.",
    icon: "users",
    href: "/admin/events/social",
  },
  {
    title: "Other Events",
    description: "Create other programs and facility events.",
    icon: "calendar",
    href: "/admin/events/other",
  },
];

export default async function EventsPage() {
  const context = staffFacilitiesEnabled() ? await readStaffAccessContext() : null;
  const available = context ? eventTypes.filter(({ href }) => canUseFacilityWorkspace(context, href)) : eventTypes;
  return (
    <AppLayout title="Add an Event" backLink={{ href: "/", label: "Operations Hub" }} description="Choose the type of event you want to create.">
      <div className="mx-auto max-w-6xl space-y-8">
        <ProgramOverview title="Event Management">
          Choose from the event tools available to your facility.
        </ProgramOverview>
        <ProgramCardGrid>
          {available.map((event) => <ProgramCard key={event.href} {...event} />)}
        </ProgramCardGrid>
      </div>
    </AppLayout>
  );
}
