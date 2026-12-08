import { NextResponse } from "next/server";
import { staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { getStaffApiDenial, readStaffAccessContext } from "@/lib/server/require-auth";

export async function GET() {
  if (!staffLifecycleEnabled()) return new NextResponse(null, { status: 404 });
  const denial = await getStaffApiDenial();
  if (denial) return denial;
  const context = await readStaffAccessContext();
  return NextResponse.json({ activeStaffSession: true, context, facilityAccessEnabled: staffFacilitiesEnabled() }, { headers: { "Cache-Control": "private, no-store" } });
}
