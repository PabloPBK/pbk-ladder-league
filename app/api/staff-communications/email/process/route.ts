import { timingSafeEqual } from "node:crypto";
import { processStaffEmail } from "@/lib/server/staff-messaging-email";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || process.env.VERCEL_ENV !== "production") return Response.json({ error: "Worker unavailable." }, { status: 503 });
  const expected = Buffer.from("Bearer " + secret);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return Response.json({ error: "Unauthorized." }, { status: 401 });
  try {
    return Response.json(await processStaffEmail(), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "Could not process staff emails." }, { status: 500 });
  }
}
