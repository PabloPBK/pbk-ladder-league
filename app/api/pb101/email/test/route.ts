import { NextResponse } from "next/server";
import { requireStaffUser, staffApiDenial } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { checkPB101Gmail, getPB101Template, updateAutomation } from "@/lib/server/pb101-email-admin";
import { isEmailType, personalizeEmail } from "@/lib/data/pb101-email";
import { EMAIL_ADDRESS, PB101_SENDER_EMAIL, sendPB101Email } from "@/lib/server/pb101-gmail";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 40;

export async function POST(request: Request) {
  let staff;
  try {
    staff = await requireStaffUser();
  } catch (error) {
    return staffApiDenial(error);
  }

  const trustedOrigins = ["https://leagues.zz2pickleball.com", "https://pbknw.com"];
  if (process.env.VERCEL_ENV === "preview") {
    for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
      if (host) trustedOrigins.push(`https://${host}`);
    }
  }
  if (!trustedOrigins.includes(request.headers.get("origin") ?? "")) {
    return NextResponse.json({ error: "Open this page on an authorized PBK site." }, { status: 403 });
  }

  const payload = await request.json().catch(() => null);
  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  const type = typeof payload?.type === "string" ? payload.type : "";
  const allowed = (process.env.PB101_TEST_EMAIL_ALLOWLIST ?? "").toLowerCase().split(",").map((item) => item.trim());
  if (payload?.confirmed !== true || !EMAIL_ADDRESS.test(email) || !isEmailType(type) || !(
    email === staff.email?.toLowerCase() || email === PB101_SENDER_EMAIL || allowed.includes(email)
  )) {
    return NextResponse.json({
      error: "Confirm the test and enter your staff sign-in email or an approved club mailbox.",
    }, { status: 400 });
  }

  const production = process.env.VERCEL_ENV === "production";
  const startedAt = new Date();
  const claim = await supabaseAdmin.from("pb101_email_automation")
    .update({ last_test_started_at: startedAt.toISOString() }).eq("id", 1)
    .or(`last_test_started_at.is.null,last_test_started_at.lt.${new Date(startedAt.getTime() - 60_000).toISOString()}`)
    .select("id").maybeSingle();
  if (claim.error || !claim.data) {
    return NextResponse.json({ error: claim.error ? "Unable to reserve a test email." : "Wait one minute before another test." }, { status: claim.error ? 503 : 429 });
  }

  let messageId: string;
  try {
    const source = await getPB101Template(type);
    const template = personalizeEmail(source, "PB101 Test", "2026-12-31");
    const accessToken = await checkPB101Gmail(production);
    messageId = await sendPB101Email({
      to: email,
      subject: `[PB101+ TEST] ${template.subject}`,
      text: `Staff verification • ${startedAt.toISOString()}\n\n${template.body}`,
    }, accessToken);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The test email could not be sent.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  try {
    await updateAutomation({ last_test_at: new Date().toISOString(), last_test_message_id: messageId });
  } catch {
    return NextResponse.json({ success: true, messageId, warning: "Gmail accepted the test, but test status could not be saved." });
  }
  return NextResponse.json({ success: true, messageId });
}
