import { NextResponse } from "next/server";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { ratingEmailCutover, stageRatingEmails } from "@/lib/server/club-rating-email-worker";
import { staffApiDenial } from "@/lib/server/require-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  let workspace;
  try { workspace = await requireClubRatingWorkspace("manage"); }
  catch (error) { return staffApiDenial(error); }
  if (!workspace.canSendExternalEmail) return NextResponse.json({ error: "External delivery is unavailable in this workspace." }, { status: 403 });
  try {
    const cutoff = await ratingEmailCutover();
    if (!cutoff) return NextResponse.json({ error: "Club Rating delivery is paused." }, { status: 503 });
    const { staged } = await stageRatingEmails(workspace.club, "announcement", false, cutoff);
    return NextResponse.json({ success: true, campaign: "historical_launch_2026_11", queued: staged });
  } catch {
    return NextResponse.json({ success: false, error: "Unable to queue the campaign." }, { status: 500 });
  }
}
