import Link from "next/link";
import { LeagueSessionRevenue } from "@/components/admin/LeagueSessionRevenue";
import { isUuid, leagueDate } from "@/lib/data/league-listings";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { getListingSeasonOptions } from "@/lib/server/league-listings";
import { requireRevenueAdmin } from "@/lib/server/require-revenue-admin";
import RevenueDetails from "./RevenueDetails";

export default async function RevenueDetailsPage({ searchParams }: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const { eventId } = await searchParams;
  try {
    await requireRevenueAdmin();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") {
      const next = eventId && isUuid(eventId) ? `/admin/revenue?eventId=${eventId}` : "/admin/revenue";
      redirect(`/login?next=${encodeURIComponent(next)}`);
    }
    if (error instanceof Error && ["STAFF_ACCESS_DENIED", "REVENUE_ACCESS_DENIED"].includes(error.message)) notFound();
    throw error;
  }

  if (eventId !== undefined) {
    if (!isUuid(eventId)) notFound();
    const { data: event, error } = await supabaseAdmin.from("league_events")
      .select("id,name,event_date,session_number,season_id").eq("id", eventId).maybeSingle();
    if (error) throw error;
    if (!event) notFound();

    return (
      <AppLayout title="Session Revenue" description={`${event.name} · ${leagueDate(event.event_date)} · Session ${event.session_number}`}
        backLink={{ href: event.season_id ? `/history?seasonId=${event.season_id}` : "/history", label: "League History" }}>
        <div className="mx-auto max-w-5xl space-y-4">
          <LeagueSessionRevenue eventId={event.id} />
          <div className="flex flex-wrap gap-4 text-sm font-semibold text-pbk-blue-light">
            <Link href="/admin/revenue" className="hover:underline">All revenue reports</Link>
            {event.season_id && (
              <a href={`/api/seasons/${event.season_id}/revenue?format=pdf`} className="hover:underline">
                Download season revenue PDF
              </a>
            )}
          </div>
        </div>
      </AppLayout>
    );
  }

  const { leagues, seasons } = await getListingSeasonOptions();
  return (
    <AppLayout title="Revenue Details" description="Review league and tournament revenue, download reports, and estimate payouts.">
      <div className="mx-auto mb-5 flex max-w-5xl flex-wrap gap-3">
        <Link href="/admin/revenue/seasons" prefetch={false}
          className="inline-flex min-h-10 items-center rounded-lg bg-pbk-gold px-4 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover">
          Past Season Reports
        </Link>
        <Link href="/admin/revenue/tournaments" prefetch={false}
          className="inline-flex min-h-10 items-center rounded-lg bg-pbk-gold px-4 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover">
          Tournament Financial Reports
        </Link>
      </div>
      <RevenueDetails leagues={leagues} seasons={seasons} />
    </AppLayout>
  );
}
