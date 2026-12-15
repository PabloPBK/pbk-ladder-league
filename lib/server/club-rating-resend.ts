import { ratingEmailSender, ratingEmailStatus } from "@/lib/data/club-rating-email";
import { isUuid } from "@/lib/data/league-listings";

const api = "https://api.resend.com/emails";

export class RatingEmailSubmissionError extends Error {
  constructor(message: string, readonly status: "failed" | "unconfirmed" | "suppressed") {
    super(message);
  }
}

export async function submitRatingEmail(apiKey: string, message: {
  id: string; recipient_email: string; subject: string; message_body: string;
}, transport = fetch) {
  let response: Response;
  try {
    response = await transport(api, {
      method: "POST", headers: {
        Authorization: "Bearer " + apiKey, "Content-Type": "application/json",
        "Idempotency-Key": "club-rating/" + message.id,
      },
      body: JSON.stringify({ from: ratingEmailSender, to: [message.recipient_email],
        subject: message.subject, text: message.message_body }),
      cache: "no-store", signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new RatingEmailSubmissionError("Resend did not confirm submission.", "unconfirmed");
  }
  const data: { id?: unknown; name?: string; message?: string } = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = data.message?.slice(0, 400) || "Resend returned HTTP " + response.status + ".";
    const status = /suppress|complaint/i.test(data.name ?? "") ? "suppressed"
      : response.status >= 500 || response.status === 409 || response.status === 408 ? "unconfirmed" : "failed";
    throw new RatingEmailSubmissionError(reason, status);
  }
  if (typeof data.id !== "string" || !isUuid(data.id)) {
    throw new RatingEmailSubmissionError("Resend accepted the request without a usable message ID.", "unconfirmed");
  }
  return data.id;
}

export async function retrieveRatingEmail(apiKey: string, id: string, transport = fetch) {
  const response = await transport(api + "/" + encodeURIComponent(id), {
    headers: { Authorization: "Bearer " + apiKey }, cache: "no-store", signal: AbortSignal.timeout(6_000),
  });
  if (!response.ok) throw new Error("Resend delivery lookup returned HTTP " + response.status + ".");
  const data: { last_event?: string; bounce?: { message?: string }; failed?: { reason?: string }; suppression?: { message?: string } } =
    await response.json();
  const status = ratingEmailStatus(data.last_event);
  const reason = ({
    bounced: data.bounce?.message ?? "The receiving server bounced this email.",
    failed: data.failed?.reason ?? "Resend reported a delivery failure.",
    suppressed: data.suppression?.message ?? "Resend suppressed delivery to this address.",
    complained: "The recipient reported this message as spam.",
    delayed: "The receiving server temporarily delayed delivery.",
  } as const)[status as "bounced" | "failed" | "suppressed" | "complained" | "delayed"] ?? null;
  return { status, provider_event: data.last_event ?? null, failure_reason: reason?.slice(0, 400) ?? null };
}
