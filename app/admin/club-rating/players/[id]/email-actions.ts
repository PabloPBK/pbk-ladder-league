"use server";

import { revalidatePath } from "next/cache";
import { ratingEmailAddress } from "@/lib/data/club-rating-email";
import { isUuid } from "@/lib/data/league-listings";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { supabaseAdmin } from "@/lib/supabase-admin";

export type EmailActionState = { error?: string; message?: string };

export async function resendRatingEmail(_state: EmailActionState, form: FormData): Promise<EmailActionState> {
  const player = form.get("player");
  const previous = form.get("delivery");
  const rawEmail = form.get("email");
  const email = rawEmail === "" || rawEmail === null ? null : ratingEmailAddress(rawEmail);
  if (typeof player !== "string" || !isUuid(player) || typeof previous !== "string" || !isUuid(previous) ||
      (rawEmail && !email)) return { error: "Enter a valid player email address." };
  try {
    const { club, user, canSendExternalEmail } = await requireClubRatingWorkspace("manage");
    if (!canSendExternalEmail || form.get("club") !== club) return { error: "Reload the player in the correct club to retry." };
    const { error } = await supabaseAdmin.rpc("retry_club_rating_resend", {
      p_club: club, p_player: player, p_previous: previous, p_actor: user.id, p_email: email,
    });
    if (error) return { error: error.code === "22023" ? error.message : "Unable to queue this retry." };
    revalidatePath("/admin/club-rating/players/" + player);
    return { message: "Email retry queued." };
  } catch {
    return { error: "Club Rating management access is required." };
  }
}
