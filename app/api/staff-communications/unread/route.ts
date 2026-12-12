import { requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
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
    return Response.json(await readStaffUnread(actor.id), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Unread count unavailable." }, { status: 503 });
  }
}
