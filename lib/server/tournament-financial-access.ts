import "server-only";
import { readStaffAccessContext } from "@/lib/server/require-auth";
import { requireRevenueAdmin } from "@/lib/server/require-revenue-admin";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { permitsStaffOperation } from "@/lib/data/staff-module-access";
import type { FinancialFacility } from "@/lib/data/tournament-financial-report";

export async function tournamentFinancialAccess(write = false) {
  const user = await requireRevenueAdmin(write ? "operate" : "view");
  const context = await readStaffAccessContext();
  const facilities: FinancialFacility[] = staffFacilitiesEnabled() && context && !context.owner
    ? (["lynnwood", "poulsbo"] as const).filter(facility => context.facilities?.includes(facility))
    : ["lynnwood", "poulsbo", "other"];
  if (!facilities.length) throw new Error("REVENUE_ACCESS_DENIED");
  const canEdit = !context?.managed || permitsStaffOperation(context.permissions?.revenue, "operate");
  return { user, facilities, canEdit };
}
