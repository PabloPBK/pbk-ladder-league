import { requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { readStationHome } from "@/lib/server/staff-message-station";
import { readStaffUnread } from "@/lib/server/staff-messaging";

export const dynamic = "force-dynamic";

export async function GET() {
  let actor;
  try {
    actor = await requireStaffUser();
  } catch (error) {
    return staffApiDenial(error);
  }
  try {
    const unread = await readStaffUnread(actor.id);
    const result = !unread.available && await readStationHome(actor.id)
      ? { available: true, count: 0 }
      : unread;
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Unread count unavailable." }, { status: 503 });
  }
}
