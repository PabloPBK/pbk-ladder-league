import { NextResponse } from "next/server";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { getStaffApiDenial } from "@/lib/server/require-auth";

export async function GET() {
  if (!staffLifecycleEnabled()) return new NextResponse(null, { status: 404 });
  const denial = await getStaffApiDenial();
  if (denial) return denial;
  return NextResponse.json({ activeStaffSession: true }, { headers: { "Cache-Control": "private, no-store" } });
}
