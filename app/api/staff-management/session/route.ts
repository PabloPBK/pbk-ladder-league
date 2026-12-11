import { NextResponse } from "next/server";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { getStaffApiDenial, readStaffAccessContext } from "@/lib/server/require-auth";

export async function GET() {
  const denial = await getStaffApiDenial();
  if (denial) return denial;
  const context = await readStaffAccessContext();
  return NextResponse.json({ activeStaffSession: true, context, facilityAccessEnabled: staffFacilitiesEnabled() }, { headers: { "Cache-Control": "private, no-store" } });
}
