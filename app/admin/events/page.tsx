import Link from "next/link";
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

export default function EventsPage() {
  return (
    <AppLayout title="Add an Event" description="Choose the type of event you want to create.">
      <div className="mx-auto max-w-6xl space-y-8">
        <ProgramOverview title="Event Management">
          Create tournaments, leagues, social events, and other club activities.
        </ProgramOverview>
        <ProgramCardGrid>
          {eventTypes.map((event) => <ProgramCard key={event.href} {...event} />)}
        </ProgramCardGrid>
        <Link href="/" className="inline-flex rounded-xl border border-zinc-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800">
          ← Back to Operations Hub
        </Link>
      </div>
    </AppLayout>
  );
}
