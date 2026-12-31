import {
  eligible,
  isAudience,
  type Employee,
} from "@/lib/data/training-audience";
import { isStaffFacility } from "@/lib/data/staff-facilities";
import { requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { listStaffDirectory } from "@/lib/server/staff-management";
import { isFrontDesk } from "@/lib/data/operations-role";
import { supabaseAdmin as db } from "@/lib/supabase-admin";

const bucket = db.storage.from("staff-training");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reply = (value: unknown, status = 200) =>
  Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error: string, status = 400) => reply({ error }, status);
async function directory(): Promise<Employee[]> {
  const [entries, locations, staff] = await Promise.all([
    listStaffDirectory(),
    db.from("staff_facility_assignments").select("user_id,facility_code"),
    db.from("staff_users").select("user_id,shared_workstation"),
  ]);
  if (locations.error || staff.error) throw Error("Staff roster unavailable");
  const individual = new Set(
    staff.data
      .filter((row) => row.shared_workstation === false)
      .map((row) => row.user_id),
  );
  return entries.map(({ id, name, email, status }) => ({
    id,
    name: name || email || id,
    active: status === "Active",
    shared: !individual.has(id),
    facilities: locations.data
      .filter((row) => row.user_id === id)
      .map((row) => row.facility_code)
      .filter(isStaffFacility),
  }));
}
async function handle(req: Request) {
  const user = await requireStaffUser().catch(() => null);
  if (!user) return staffApiDenial(new Error("STAFF_ACCESS_DENIED"));
  const uid = user.id;
  const manager =
    uid === process.env.PBK_STAFF_MANAGEMENT_OWNER_ID && !isFrontDesk(user);
  const suspended = await db
    .from("staff_account_suspensions")
    .select("user_id")
    .eq("user_id", uid)
    .maybeSingle();
  if (suspended.error || suspended.data)
    return fail("Staff access required.", 403);
  const videos = () => db.from("training_videos");
  const tasks = () => db.from("training_assignments");
  if (req.method === "GET") {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const q = tasks()
        .select("user_id,video_id,completed_at,assigned_at")
        .order("video_id")
        .order("user_id")
        .range(offset, offset + 499);
      const { data, error } = await (manager ? q : q.eq("user_id", uid));
      if (error) throw error;
      rows.push(...data);
      if (data.length < 500) break;
    }
    const library = videos()
      .select("id,title")
      .order("created_at", { ascending: false });
    const { data, error } = await (manager
      ? library
      : library.in(
          "id",
          rows.map((r) => r.video_id),
        ));
    if (error) throw error;
    return reply({
      uid,
      manager,
      rows,
      videos: data,
      people: manager ? await directory() : [],
    });
  }
  if (
    req.headers.get("content-type") !== "application/json" ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("Invalid request", 403);
  const {
    action,
    id,
    title,
    users,
    audience = "individual",
  } = await req.json();
  if (action === "upload" && manager) {
    const id = crypto.randomUUID();
    const { data, error } = await bucket.createSignedUploadUrl(id + ".mp4");
    if (error) throw error;
    return reply({ id, token: data.token });
  }
  if (typeof id !== "string" || !uuid.test(id)) return fail("Select a video.");
  if (action === "play" || action === "complete") {
    const { data, error } = await tasks()
      .select("completed_at")
      .eq("video_id", id)
      .eq("user_id", uid)
      .maybeSingle();
    if (error) throw error;
    if (!data && (!manager || action === "complete"))
      return fail("No assignment found.", 403);
    if (action === "play") {
      const result = await bucket.createSignedUrl(id + ".mp4", 3600);
      if (result.error) throw result.error;
      return reply({ url: result.data.signedUrl });
    }
    if (!data?.completed_at) {
      const result = await tasks()
        .update({ completed_at: new Date().toISOString() })
        .eq("user_id", uid)
        .eq("video_id", id)
        .is("completed_at", null);
      if (result.error) throw result.error;
    }
    return reply({ ok: true });
  }
  if (!manager) return fail("Owner access required.", 403);
  if (action === "publish") {
    if (typeof title !== "string" || !title.trim() || title.length > 160)
      return fail("Enter a title.");
    const file = await bucket.info(id + ".mp4");
    if (file.error || !file.data) return fail("Upload missing. Please retry.");
    const { error } = await videos().upsert(
      { id, title: title.trim(), created_by: uid },
      { ignoreDuplicates: true },
    );
    if (error) throw error;
    return reply({ ok: true });
  }
  if (action === "assign" && Array.isArray(users) && users.length) {
    if (!isAudience(audience)) return fail("Choose a valid training group.");
    const targets = new Set(
      eligible(await directory(), audience).map((p) => p.id),
    );
    const ids = [...new Set(users)];
    if (!ids.every((id) => typeof id === "string" && targets.has(id)))
      return fail(
        "The staff roster changed. Refresh and review the recipients.",
        409,
      );
    const { data, error } = await tasks()
      .upsert(
        ids.map((user_id) => ({ user_id, video_id: id, assigned_by: uid })),
        { ignoreDuplicates: true, onConflict: "video_id,user_id" },
      )
      .select("user_id");
    if (error) throw error;
    return reply({ ok: true, added: data.length });
  }
  return fail("Invalid action.");
}
export async function GET(req: Request) {
  try {
    return await handle(req);
  } catch {
    return fail("Training request failed. Refresh and retry.", 500);
  }
}
export const POST = GET;
