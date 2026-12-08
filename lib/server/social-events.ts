import "server-only";

import { lynnwoodToday, type SocialEvent, type StaffSocialEvent } from "@/lib/data/social-events";
import { isFrontDesk } from "@/lib/data/operations-role";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

const publicFields = "id,title,event_date,start_time,location,description,registration_url,image_path,image_alt";

export async function requireSocialEventsStaff(level: "view" | "manage" = "view") {
  const user = await requireStaffUser({ modules: ["publishing"], level }, "lynnwood");
  if (isFrontDesk(user)) throw new Error("STAFF_ACCESS_DENIED");
}

export async function listStaffSocialEvents(): Promise<StaffSocialEvent[]> {
  const { data, error } = await supabaseAdmin.from("social_events")
    .select(`${publicFields},status,updated_at`).order("event_date", { ascending: false }).order("title");
  if (error) throw error;
  return data ?? [];
}

export async function listPublicSocialEvents(): Promise<SocialEvent[]> {
  const { data, error } = await supabaseAdmin.from("social_events").select(publicFields)
    .eq("status", "published").gte("event_date", lynnwoodToday()).order("event_date").order("start_time").order("id");
  if (error) throw error;
  return data ?? [];
}
