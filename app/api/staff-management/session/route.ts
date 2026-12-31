import { cookies } from "next/headers";
import { poulsboRatingEnabled, ratingClubCookie, ratingClubForStaff, ratingClubsForStaff } from "@/lib/data/club-rating-workspace";
import { NextResponse } from "next/server";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { staffSidebarProfile } from "@/lib/data/staff-sidebar-profile";
import { isFrontDesk } from "@/lib/data/operations-role";
import { readStaffAccessContext, requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  try {
    const user = await requireStaffUser();
    const context = await readStaffAccessContext();
    const frontDesk = isFrontDesk(user);
    const legacy = !context?.managed && !frontDesk;
    const [staff, employee, facility, revenue] = await Promise.all([
      supabaseAdmin.from("staff_users").select("first_name,last_name,job_position").eq("user_id", user.id).maybeSingle(),
      supabaseAdmin.from("communication_employees").select("display_name,position,facilities").eq("staff_user_id", user.id).maybeSingle(),
      legacy ? supabaseAdmin.from("facility_operations_admins").select("user_id").eq("user_id", user.id).maybeSingle() : null,
      legacy ? supabaseAdmin.from("league_revenue_admins").select("user_id").eq("user_id", user.id).maybeSingle() : null,
    ]);
    const profile = staffSidebarProfile(user, staff.data, employee.data, context);
    return NextResponse.json({
      activeStaffSession: true,
      context,
      facilityAccessEnabled: staffFacilitiesEnabled(),
      activeFacility: staffFacilitiesEnabled() && context && ratingClubsForStaff(context).length
        ? ratingClubForStaff(context, (await cookies()).get(ratingClubCookie)?.value) : undefined,
      poulsboRating: poulsboRatingEnabled(),
      frontDesk,
      profile,
      staffManagement: !frontDesk && user.id === process.env.PBK_STAFF_MANAGEMENT_OWNER_ID,
      legacyFacilityAdmin: !facility?.error && !!facility?.data,
      legacyRevenue: !revenue?.error && !!revenue?.data,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return staffApiDenial(error);
  }
}
