

import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";

export const dynamic = "force-dynamic";

type Feature = {
  title: string;
  description: string;
  status: "Available" | "Coming soon";
  href?: string;
};

export default async function ClubRatingPage() {
  const { club } = await requireClubRatingWorkspace();
  const ratingOnly = club === "poulsbo";

  const features: Feature[] = [
    {
      title: "Rating Sessions",
      description:
        "Create rating sessions, import PodPlay rosters, manage attendance, and record PB Vision scores.",
      status: "Available",
      href: "/admin/club-rating/sessions",
    },
    {
      title: "Player Ratings",
      description: "View player qualification progress, completed games, Club Ratings, and renewal status.",
      status: "Available",
      href: "/admin/club-rating/players",
    },
    {
      title: "Overdue Ratings",
      description: "Review players with overdue rating renewals and manage required PodPlay follow-up tasks.",
      status: "Available",
      href: "/admin/club-rating/overdue",
    },
    {
      title: "Rating Restorations",
      description: "Review rating restoration tasks and manage Club Rating restorations in PodPlay.",
      status: "Available",
      href: "/admin/club-rating/restorations",
    },
    {
      title: "Rating History",
      description:
        "Review official ratings, mandatory renewals, optional improvement attempts, and historical changes.",
      status: "Coming soon",
    },
  ];

  return (
    <AppLayout
      showNavigation={!ratingOnly}
      showStaffInbox={ratingOnly}
      backLink={ratingOnly ? undefined : { href: "/", label: "Operations Hub" }}
      title={club === "poulsbo" ? "Poulsbo Club Rating" : "PBK Club Rating"}
      description="Manage player evaluations, rating sessions, and Club Rating reliability."
    >
      <div className="mx-auto max-w-6xl space-y-8">
        <ProgramOverview title="Club Rating Dashboard" eyebrow="Club Rating Administration">
          Manage PBK Club Ratings independently from DUPR. Players qualify after 12 games and maintain their
          rating through qualifying six-game sessions.
        </ProgramOverview>

        <ProgramCardGrid>
          {features.map((feature) => <ProgramCard key={feature.title} {...feature} />)}
        </ProgramCardGrid>

        <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
          <h3 className="text-lg font-bold text-white">
            Rating Program Rules
          </h3>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-3xl font-black text-yellow-400">
                12
              </p>

              <p className="mt-1 text-sm text-zinc-400">
                Games for initial qualification
              </p>
            </div>

            <div>
              <p className="text-3xl font-black text-yellow-400">
                6
              </p>

              <p className="mt-1 text-sm text-zinc-400">
                Minimum games per renewal session
              </p>
            </div>

            <div>
              <p className="text-3xl font-black text-yellow-400">
                3 months
              </p>

              <p className="mt-1 text-sm text-zinc-400">
                Rating reliability period
              </p>
            </div>
          </div>
        </section>

      </div>
    </AppLayout>
  );
}
