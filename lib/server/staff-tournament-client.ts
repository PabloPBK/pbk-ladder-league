import "server-only";

import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import type { StaffPermission } from "@/lib/data/staff-module-access";
import { requireStaffUser } from "@/lib/server/require-auth";
import { createClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function staffTournamentClient(level: Exclude<StaffPermission, "none"> = "view") {
  await requireStaffUser({ modules: ["publishing"], level });
  return staffFacilitiesEnabled() ? await createClient() : supabaseAdmin;
}
