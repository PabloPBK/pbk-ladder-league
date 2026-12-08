"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { clubRatingWorkspacePath, poulsboRatingEnabled, ratingClubCookie } from "@/lib/data/club-rating-workspace";
import { isStaffFacility } from "@/lib/data/staff-facilities";
import { requireStaffManagementOwner } from "@/lib/server/staff-management";

export async function switchClubRatingWorkspace(form: FormData) {
  await requireStaffManagementOwner();
  const club = form.get("club");
  if (!poulsboRatingEnabled() || !isStaffFacility(club)) return;
  (await cookies()).set(ratingClubCookie, club, {
    httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 12 * 60 * 60,
  });
  redirect(clubRatingWorkspacePath);
}
