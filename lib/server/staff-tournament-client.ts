import "server-only";

import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { staffSandboxEnabled } from "@/lib/data/staff-lifecycle";
import type { StaffPermission } from "@/lib/data/staff-module-access";
import { requireStaffUser } from "@/lib/server/require-auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export function tournamentPublicationTarget() {
  if (staffSandboxEnabled()) return "sandbox";
  if (process.env.VERCEL_ENV === "production") return "production";
  return null;
}

export async function staffTournamentClient(
  level: Exclude<StaffPermission, "none"> = "view",
  { requireStaffSession = false } = {},
) {
  await requireStaffUser({ modules: ["publishing"], level });
  if (level === "manage" && process.env.VERCEL_ENV === "preview" && !staffSandboxEnabled()) {
    throw new Error("STAFF_ACCESS_DENIED");
  }
  return (requireStaffSession || staffFacilitiesEnabled()) ? await createClient() : supabaseAdmin;
}
