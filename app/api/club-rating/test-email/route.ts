
import { NextResponse } from "next/server";
import { requireClubRatingWorkspace } from "@/lib/server/club-rating-workspace";
import { ratingEmailTestRecipient } from "@/lib/data/club-rating-email";
import { processRatingDeliveries, queueRatingEmail, ratingEmailCutover } from "@/lib/server/club-rating-email-worker";

export const runtime = "nodejs";

const TEST_EMAIL = ratingEmailTestRecipient;

const testMessages = [
  {
    subject: "[TEST] PBK Club Rating - Current",
    text: `Hi Test Player,

Your PBK Club Rating information is ready.

Club Rating: 3.750
Status: Current
Qualification Date: November 1, 2026

Your rating is currently qualified. Continue participating in qualifying sessions to maintain your rating reliability.

This is a TEST email. No player information has been changed.

Pickleball Kingdom Lynnwood`,
  },
  {
    subject: "[TEST] PBK Club Rating - Below 50% Reliability",
    text: `Hi Test Player,

Your PBK Club Rating information is ready.

Club Rating: 3.750
Status: Below 50% Reliability

Your historical rating has been preserved, but your reliability is currently below 50%.

Additional qualifying sessions can help you improve your rating reliability.

This is a TEST email. No player information has been changed.

Pickleball Kingdom Lynnwood`,
  },
  {
    subject: "[TEST] PBK Club Rating - Provisional",
    text: `Hi Test Player,

Your PBK Club Rating information is ready.

Recorded Rating: 3.750
Status: Provisional

Your historical rating has been preserved. However, you have not yet completed the requirements for an officially qualified Club Rating.

Our Club Rating program requires two qualifying sessions of six PB Vision-rated games each.

This is a TEST email. No player information has been changed.

Pickleball Kingdom Lynnwood`,
  },
];

export async function POST() {
  try {
    const { canSendExternalEmail, club } = await requireClubRatingWorkspace("manage");
    if (!canSendExternalEmail) return NextResponse.json({ error: "External delivery is unavailable in this workspace." }, { status: 403 });

    if (!process.env.RESEND_API_KEY) return NextResponse.json({ error: "Resend is not configured." }, { status: 503 });
    const cutoff = await ratingEmailCutover();
    const results = [];
    for (const message of testMessages) {
      const id = await queueRatingEmail({ club, source: "test", source_id: crypto.randomUUID(), player_id: null,
        recipient_email: TEST_EMAIL, subject: message.subject, message_body: club === "poulsbo"
          ? message.text.replace("Pickleball Kingdom Lynnwood", "Pickleball Kingdom Poulsbo") : message.text,
        notification_type: "configuration_test", staff_notice: true });
      const outcome = await processRatingDeliveries({ cutoff, id });
      results.push({ subject: message.subject, sent: outcome.sent === 1 });
    }
    return NextResponse.json({ success: results.every(result => result.sent), recipient: TEST_EMAIL,
      sent: results.filter(result => result.sent).length, results });
  } catch (error) {
    console.error("Club Rating test email failed:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Unable to complete Club Rating email test.",
      },
      { status: 500 }
    );
  }
}
