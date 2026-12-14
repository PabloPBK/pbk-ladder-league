import { NextResponse } from "next/server";
import { requireStaffRoute, staffApiDenial } from "@/lib/server/require-auth";
import { getTVDatabase } from "@/lib/server/tv-database";

export async function GET() {
  try {
    await requireStaffRoute("/api/facility-schedule/wristband-palette");
  } catch (error) {
    return staffApiDenial(error);
  }

  try {
    const { data, error } = await getTVDatabase().from("facility_wristband_colors")
      .select("id, name, hex_color, is_active")
      .eq("facility_id", "lynnwood")
      .eq("is_active", true)
      .order("name");
    if (error) throw error;
    return NextResponse.json({ colors: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Unable to load the schedule wristband palette:", error);
    return NextResponse.json({ error: "Unable to load the schedule wristband palette." }, { status: 500 });
  }
}
