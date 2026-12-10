import "server-only";

import { cookies } from "next/headers";
import { poulsboRatingEnabled, ratingClubCookie, ratingClubForStaff, ratingClubsForStaff } from "@/lib/data/club-rating-workspace";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { staffSandboxEnabled } from "@/lib/data/staff-lifecycle";
import type { StaffPermission } from "@/lib/data/staff-module-access";
import { readStaffAccessContext, requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function requireClubRatingWorkspace(level: Exclude<StaffPermission, "none"> = "view") {
  const rule = { modules: ["club_rating"] as const, level };
  if (!poulsboRatingEnabled()) {
    return {
      user: await requireStaffUser(rule, "lynnwood"),
      db: supabaseAdmin.schema("public"),
      club: "lynnwood" as const,
      availableClubs: ["lynnwood"] as StaffFacility[],
      canSendExternalEmail: !staffSandboxEnabled(),
    };
  }

  // The workspace must match a facility the signed-in user can access.
  const access = await readStaffAccessContext();
  if (!access?.staff || access.suspended) throw new Error("STAFF_ACCESS_DENIED");
  const selected = (await cookies()).get(ratingClubCookie)?.value;
  const club = ratingClubForStaff(access, selected);
  const user = await requireStaffUser(rule, club);
  return {
    user,
    db: supabaseAdmin.schema(club === "poulsbo" ? "pbk_poulsbo_rating" : "public"),
    club,
    availableClubs: ratingClubsForStaff(access),
    canSendExternalEmail: club === "lynnwood" && !staffSandboxEnabled(),
  };
}
