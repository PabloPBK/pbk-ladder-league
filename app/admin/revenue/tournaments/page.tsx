import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { tournamentFinancialAccess } from "@/lib/server/tournament-financial-access";
import TournamentFinancialReports from "./TournamentFinancialReports";

export default async function TournamentFinancialReportsPage() {
  let access;
  try {
    access = await tournamentFinancialAccess();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Frevenue%2Ftournaments");
    if (error instanceof Error && ["STAFF_ACCESS_DENIED", "REVENUE_ACCESS_DENIED"].includes(error.message)) notFound();
    throw error;
  }
  return (
    <AppLayout title="Tournament Financial Reports" description="Enter tournament figures, review the calculated totals and create an ownership report."
      backLink={{ href: "/admin/revenue", label: "Revenue Reports" }}>
      <TournamentFinancialReports facilities={access.facilities} canEdit={access.canEdit} />
    </AppLayout>
  );
}
