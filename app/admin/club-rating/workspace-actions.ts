"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  clubRatingWorkspacePath,
  poulsboRatingEnabled,
  ratingClubCookie,
  ratingClubCookieOptions,
} from "@/lib/data/club-rating-workspace";
import { isStaffFacility } from "@/lib/data/staff-facilities";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";

export async function switchClubRatingWorkspace(form: FormData) {
  const club = form.get("club");
  if (!poulsboRatingEnabled() || !isStaffFacility(club)) return;
  const workspace = await requireClubRatingWorkspace();
  if (!workspace.availableClubs.includes(club)) redirect("/staff-access-unavailable");
  (await cookies()).set(ratingClubCookie, club, ratingClubCookieOptions);
  redirect(clubRatingWorkspacePath);
}
