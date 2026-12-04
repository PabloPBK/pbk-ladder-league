import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { requireRevenueAdmin } from "@/lib/server/require-revenue-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

type PastSeason = {
  id: string;
  name: string;
  leagues: { name: string } | null;
  league_events: { status: string; league_session_revenue: { event_id: string } | null }[];
};

export default async function PastSeasonReportsPage() {
  try {
    await requireRevenueAdmin();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Frevenue%2Fseasons");
    if (error instanceof Error && ["STAFF_ACCESS_DENIED", "REVENUE_ACCESS_DENIED"].includes(error.message)) notFound();
    throw error;
  }

  const { data: seasons, error } = await supabaseAdmin.from("seasons")
    .select("id, name, leagues(name), league_events(status, league_session_revenue(event_id))").eq("status", "complete")
    .order("start_date", { ascending: false, nullsFirst: false }).order("name", { ascending: false })
    .overrideTypes<PastSeason[], { merge: false }>();
  if (error) throw error;

  return (
    <AppLayout title="Past Season Reports" backLink={{ href: "/admin/revenue", label: "Revenue Details" }}
      description="Download a PDF with revenue, prize allocations, winners, and recorded entries for a completed season.">
      <div className="mx-auto max-w-4xl">
        {seasons?.length ? (
          <ul className="divide-y divide-pbk-line rounded-2xl border border-pbk-line bg-pbk-panel">
            {seasons.map(({ id, name, leagues, league_events }) => {
              const completed = league_events.filter(({ status }) => status === "complete");
              const saved = completed.filter(({ league_session_revenue }) => league_session_revenue).length;
              return (
                <li key={id} className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
                  <div>
                    <h2 className="text-lg font-bold">{name}</h2>
                    {leagues?.name && <p className="mt-1 text-sm text-pbk-muted">{leagues.name.trim()}</p>}
                    <p className="mt-1 text-sm text-pbk-muted">{saved} of {completed.length} completed sessions have revenue saved</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <Link href={`/history?seasonId=${id}`} prefetch={false} className="text-sm font-semibold text-pbk-blue-light hover:underline">View sessions</Link>
                    <a href={`/api/seasons/${id}/revenue?format=pdf`}
                      aria-label={`Download PDF for ${leagues?.name?.trim() ? `${leagues.name.trim()} · ` : ""}${name}`}
                      className="rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover">
                      Download PDF
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-pbk-muted">No completed seasons are available yet.</p>}
      </div>
    </AppLayout>
  );
}
