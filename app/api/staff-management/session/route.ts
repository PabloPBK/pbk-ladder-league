import { NextResponse } from "next/server";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { isPoulsboRatingStaff, poulsboRatingEnabled } from "@/lib/data/club-rating-workspace";
import { isFrontDesk } from "@/lib/data/operations-role";
import { readStaffAccessContext, requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  try {
    const user = await requireStaffUser();
    const context = await readStaffAccessContext();
    const frontDesk = isFrontDesk(user);
    const [facility, revenue] = !context?.managed && !frontDesk ? await Promise.all([
      supabaseAdmin.from("facility_operations_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabaseAdmin.from("league_revenue_admins").select("user_id").eq("user_id", user.id).maybeSingle(),
    ]) : [null, null];
    return NextResponse.json({
      activeStaffSession: true,
      context,
      facilityAccessEnabled: staffFacilitiesEnabled(),
      frontDesk,
      poulsboRatingOnly: !!context && poulsboRatingEnabled() && isPoulsboRatingStaff(context),
      staffManagement: !frontDesk && user.id === process.env.PBK_STAFF_MANAGEMENT_OWNER_ID,
      legacyFacilityAdmin: !facility?.error && !!facility?.data,
      legacyRevenue: !revenue?.error && !!revenue?.data,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return staffApiDenial(error);
  }
}
