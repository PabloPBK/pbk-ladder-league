import { NextResponse } from "next/server";
import { noShowToday } from "@/lib/data/open-play-no-show-billing";
import { noShowFacilityId, validNoShowDate } from "@/lib/data/open-play-no-shows";
import { facilityAdminApiDenial, requireFacilityAdmin } from "@/lib/server/require-facility-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  let user;
  try {
    user = await requireFacilityAdmin("open_play", "manage", "lynnwood");
  } catch (error) {
    return facilityAdminApiDenial(error);
  }

  const body = await request.json().catch(() => null);
  const { date, action, version } = body ?? {};
  const today = noShowToday();
  if (typeof date !== "string" || !validNoShowDate(date) || date > today ||
      (action !== "complete" && action !== "reopen") || !Number.isSafeInteger(version) || version < 0) {
    return NextResponse.json({ error: "Choose a valid review date and action." }, { status: 400 });
  }
  if (action === "complete" && date === today && body.confirmEnded !== true) {
    return NextResponse.json({ error: "Confirm that today’s Open Play sessions have ended." }, { status: 400 });
  }

  const name = [user.user_metadata?.full_name, user.user_metadata?.name, user.email]
    .find((value): value is string => typeof value === "string" && !!value.trim()) ?? user.id;
  const { data, error } = await supabaseAdmin.rpc("change_open_play_daily_review", {
    review_facility: noShowFacilityId, review_date: date, review_action: action, expected_version: version,
    recorded_by: user.id, recorded_by_name: name.trim().slice(0, 160),
  });
  if (error) {
    console.error("Unable to update the Open Play daily review:", error.code);
    return NextResponse.json({ error: "Unable to update the daily review. Try again." }, { status: 500 });
  }
  if (data === "pending") return NextResponse.json({ error: "Resolve all pending records before completing this date." }, { status: 409 });
  if (data === "changed") return NextResponse.json({ error: "This date changed. Check the refreshed history before trying again." }, { status: 409 });
  return NextResponse.json({ status: data }, { headers: { "Cache-Control": "private, no-store" } });
}
