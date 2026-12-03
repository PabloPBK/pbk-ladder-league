import "server-only";

import { socialEventImageMaxBytes, socialEventImageTypes } from "@/lib/data/social-events";
import { supabaseAdmin } from "@/lib/supabase-admin";

export function socialEventImageBucket() {
  return supabaseAdmin.storage.from("social-event-images");
}

export async function readSocialEventImage(file: File) {
  if (file.size === 0 || file.size > socialEventImageMaxBytes || !Object.hasOwn(socialEventImageTypes, file.type)) {
    throw new Error("Choose a non-empty JPG, PNG, or WebP image up to 3 MB.");
  }
  const type = file.type as keyof typeof socialEventImageTypes;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);
  const valid = {
    "image/jpeg": startsWith([0xff, 0xd8, 0xff]),
    "image/png": startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    "image/webp": startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8),
  };
  if (!valid[type]) throw new Error("This file does not match its image format.");
  return { bytes, type, extension: socialEventImageTypes[type] };
}

export async function deleteSocialEventImage(path: string) {
  try {
    const { error } = await socialEventImageBucket().remove([path]);
    if (error) throw error;
  } catch (error) {
    console.error("Unable to clean up social event image", error);
  }
}
