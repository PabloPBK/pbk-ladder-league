import { NextResponse } from "next/server";
import { staffApiDenial } from "@/lib/server/require-auth";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    await requireStaffManagementOwner();
    return NextResponse.json({ allowed: true }, { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "STAFF_MANAGEMENT_ACCESS_DENIED") {
      return NextResponse.json({ error: "Staff management access is required." }, { status: 403, headers });
    }
    return staffApiDenial(error);
  }
}
