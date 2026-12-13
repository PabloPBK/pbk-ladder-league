import { lynnwoodStationEmail } from "@/lib/data/staff-message-station";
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
    const unread = actor.email?.toLowerCase() === lynnwoodStationEmail
      ? { available: !!await readStationHome(actor.id), count: 0 }
      : await readStaffUnread(actor.id);
    return Response.json(unread, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Unread count unavailable." }, { status: 503 });
  }
}
