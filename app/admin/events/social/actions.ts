"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/data/league-listings";
import { lynnwoodToday, parseSocialEvent, socialEventAdminPath, socialEventPublicPath } from "@/lib/data/social-events";
import { requireSocialEventsStaff } from "@/lib/server/social-events";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function saveSocialEvent(_previous: string, form: FormData): Promise<string> {
  try {
    await requireSocialEventsStaff();
  } catch (error) {
    console.error("Social events staff access failed", error);
    return "Staff access is required. Sign in and try again.";
  }

  const id = String(form.get("id") ?? "");
  const revision = String(form.get("revision") ?? "");
  if (!isUuid(id)) return "This editor has expired. Reload the page and try again.";

  let event: ReturnType<typeof parseSocialEvent>;
  try {
    event = parseSocialEvent(form);
  } catch (error) {
    return error instanceof Error ? error.message : "Check the event details and try again.";
  }
  if (event.status === "published" && event.event_date < lynnwoodToday()) {
    return "Choose today or a future date before publishing.";
  }

  const table = supabaseAdmin.from("social_events");
  const { data, error } = revision
    ? await table.update({ ...event, updated_at: new Date().toISOString() }).eq("id", id).eq("updated_at", revision).select("id").maybeSingle()
    : await table.upsert({ ...event, id }, { onConflict: "id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (error) {
    console.error("Unable to save social event", error);
    return "Unable to save the event. Check your connection and try again.";
  }
  if (!data && revision) return "This event was changed in another tab. Reload it before saving again.";

  revalidatePath(socialEventAdminPath);
  revalidatePath(socialEventPublicPath);
  redirect(`${socialEventAdminPath}?edit=${id}&saved=${data ? event.status : "existing"}`);
}
