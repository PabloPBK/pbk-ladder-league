import type { NextRequest } from "next/server";
import { isUuid } from "@/lib/data/league-listings";
import { lynnwoodToday, socialEventImageTypes } from "@/lib/data/social-events";
import { socialEventImageBucket } from "@/lib/server/social-event-images";
import { requireSocialEventsStaff } from "@/lib/server/social-events";
import { supabaseAdmin } from "@/lib/supabase-admin";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response(null, { status: 404, headers });

  const preview = request.nextUrl.searchParams.get("preview") === "1";
  if (preview) {
    try {
      await requireSocialEventsStaff();
    } catch {
      return new Response(null, { status: 404, headers });
    }
  }

  const query = supabaseAdmin.from("social_events").select("image_path").eq("id", id);
  if (!preview) query.eq("status", "published").gte("event_date", lynnwoodToday());

  const { data: event, error } = await query.maybeSingle();
  if (error) {
    console.error("Unable to look up social event image", error);
    return new Response(null, { status: 503, headers });
  }
  if (!event?.image_path) return new Response(null, { status: 404, headers });

  const { data: image, error: downloadError } = await socialEventImageBucket().download(event.image_path);
  if (downloadError || !image || !Object.hasOwn(socialEventImageTypes, image.type)) {
    return new Response(null, { status: 404, headers });
  }
  return new Response(image, { headers: { ...headers, "Content-Type": image.type } });
}
