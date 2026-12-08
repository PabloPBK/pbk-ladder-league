"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isUuid } from "@/lib/data/league-listings";
import { lynnwoodToday, parseSocialEvent, socialEventAdminPath, socialEventPublicPath } from "@/lib/data/social-events";
import { deleteSocialEventImage, readSocialEventImage, socialEventImageBucket } from "@/lib/server/social-event-images";
import { requireSocialEventsStaff } from "@/lib/server/social-events";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function saveSocialEvent(_previous: string, form: FormData): Promise<string> {
  try {
    await requireSocialEventsStaff("manage");
  } catch (error) {
    console.error("Social events staff access failed", error);
    return "Staff access is required. Sign in and try again.";
  }

  const id = String(form.get("id") ?? "");
  const revision = String(form.get("revision") ?? "");
  if (!isUuid(id)) return "This editor has expired. Reload the page and try again.";

  const file = form.get("image");
  const removeImage = form.get("remove_image") === "1";
  const imageAlt = String(form.get("image_alt") ?? "").trim();
  if (imageAlt.length > 200) return "Keep the image description within 200 characters.";

  let event: ReturnType<typeof parseSocialEvent>;
  let image: Awaited<ReturnType<typeof readSocialEventImage>> | null = null;
  try {
    event = parseSocialEvent(form);
    if (file instanceof File) image = await readSocialEventImage(file);
  } catch (error) {
    return error instanceof Error ? error.message : "Check the event details and try again.";
  }
  if (event.status === "published" && event.event_date < lynnwoodToday()) {
    return "Choose today or a future date before publishing.";
  }

  const table = supabaseAdmin.from("social_events");
  let previousImage: string | null = null;
  if (revision && (image || removeImage)) {
    const { data, error } = await table.select("image_path").eq("id", id).eq("updated_at", revision).maybeSingle();
    if (error) {
      console.error("Unable to check social event revision", error);
      return "Unable to check the event. Try again.";
    }
    if (!data) return "This event was changed in another tab. Reload it before saving again.";
    previousImage = data.image_path;
  }

  const uploadedPath = image ? `${id}/${crypto.randomUUID()}.${image.extension}` : null;
  if (image && uploadedPath) {
    const { error } = await socialEventImageBucket().upload(uploadedPath, image.bytes, { contentType: image.type });
    if (error) {
      console.error("Unable to upload social event image", error);
      return "Unable to upload the event image. Try again.";
    }
  }
  const changes = {
    ...event,
    ...(uploadedPath || removeImage ? { image_path: uploadedPath } : {}),
    ...(uploadedPath || removeImage || form.has("image_alt") ? { image_alt: removeImage && !uploadedPath ? "" : imageAlt } : {}),
  };

  const { data, error } = revision
    ? await table.update({ ...changes, updated_at: new Date().toISOString() }).eq("id", id).eq("updated_at", revision).select("id").maybeSingle()
    : await table.upsert({ ...changes, id }, { onConflict: "id", ignoreDuplicates: true }).select("id").maybeSingle();
  if (error) {
    // A failed response can follow a successful write. Only delete when the row can be checked.
    if (uploadedPath) {
      const current = await table.select("image_path").eq("id", id).maybeSingle();
      if (!current.error && current.data?.image_path !== uploadedPath) await deleteSocialEventImage(uploadedPath);
    }
    console.error("Unable to save social event", error);
    return "Unable to save the event. Check your connection and try again.";
  }
  if (!data && uploadedPath) await deleteSocialEventImage(uploadedPath);
  if (!data && revision) return "This event was changed in another tab. Reload it before saving again.";
  if (data && previousImage) await deleteSocialEventImage(previousImage);

  revalidatePath(socialEventAdminPath);
  revalidatePath(socialEventPublicPath);
  redirect(`${socialEventAdminPath}?edit=${id}&saved=${data ? event.status : "existing"}`);
}
