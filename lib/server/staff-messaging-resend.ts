import { isEmployeeId } from "@/lib/data/staff-communications";
import { staffMessageUrl, type DeliveryStatus } from "@/lib/data/staff-messaging";

const resendEmails = "https://api.resend.com/emails";
const sender = "Pickleball Kingdom Northwest <noreply@mail.pbknw.com>";

export class ResendSubmissionError extends Error {
  constructor(message: string, readonly outcome: "retry" | "failed" | "unconfirmed") {
    super(message);
  }
}

export async function submitStaffEmail(apiKey: string, email: {
  id: string; recipient_email: string; message_id: string; subject: string;
  kind: "message" | "reminder"; requires_acknowledgment: boolean;
}, transport = fetch) {
  const link = new URL(staffMessageUrl({ message: email.message_id }), "https://pbknw.com").href;
  const reminder = email.kind === "reminder";
  const response = await transport(resendEmails, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + apiKey,
      "Content-Type": "application/json",
      "Idempotency-Key": "staff-communications/" + email.id,
    },
    body: JSON.stringify({
      from: sender, to: [email.recipient_email],
      subject: reminder ? "Acknowledgment reminder: " + email.subject : email.subject,
      text: [
        reminder ? "A staff message is still waiting for your acknowledgment." : "You have a new PBK Northwest staff message.",
        link,
        email.requires_acknowledgment ? "Open the message and choose a response or acknowledge it after reading." : "Sign in with your staff account to read the message and respond if prompted.",
      ].join("\n\n"),
    }),
    cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    const detail: { name?: string } | null = response.status === 409 ? await response.json().catch(() => null) : null;
    const outcome = response.status === 429 || response.status >= 500 || detail?.name === "concurrent_idempotent_requests"
      ? "retry" : response.status === 409 ? "unconfirmed" : "failed";
    throw new ResendSubmissionError("Resend returned HTTP " + response.status + ".", outcome);
  }
  const accepted: { id?: unknown } = await response.json();
  if (!isEmployeeId(accepted.id)) throw new ResendSubmissionError("Resend did not return a valid submission ID.", "retry");
  return accepted.id;
}

const deliveryEvents: DeliveryStatus[] = ["delivered", "delivery_delayed", "bounced", "complained", "suppressed", "failed"];

export async function retrieveStaffEmailStatus(apiKey: string, providerId: string, transport = fetch) {
  const response = await transport(resendEmails + "/" + encodeURIComponent(providerId), {
    headers: { Authorization: "Bearer " + apiKey },
    cache: "no-store", signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("Resend status lookup returned HTTP " + response.status + ".");
  const { last_event }: { last_event?: unknown } = await response.json();
  return deliveryEvents.find(event => event === last_event) ?? null;
}
