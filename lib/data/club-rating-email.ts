export const ratingEmailSender = "Pickleball Kingdom – Club Ratings <ratings@mail.pbknw.com>";
export const ratingEmailTestRecipient = "delivered@resend.dev";

export type RatingEmailStatus = "pending" | "sending" | "sent" | "delivered" | "delayed" |
  "bounced" | "failed" | "suppressed" | "complained" | "cancelled" | "unconfirmed";
export type RatingEmailHistory = {
  id: string;
  recipient_email: string;
  subject: string;
  notification_type: string;
  status: RatingEmailStatus;
  provider_id: string | null;
  created_at: string;
  sent_at: string | null;
  failure_reason: string | null;
  retryable: boolean;
  legacy?: boolean;
};

export function ratingEmailAddress(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const normalized = input.trim().toLowerCase();
  return normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export function ratingEmailStatus(event: unknown): RatingEmailStatus | null {
  switch (event) {
    case "sent": return "sent";
    case "delivered": case "opened": case "clicked": return "delivered";
    case "delivery_delayed": return "delayed";
    case "bounced": case "failed": case "suppressed": case "complained": return event;
    default: return null;
  }
}

export function currentRenewalText(text: string, deadline: string) {
  return text.replace(/(next (?:mandatory renewal|renewal deadline): |next renewal deadline is )\d{4}-\d{2}-\d{2}/gi,
    (_match, label: string) => label + deadline);
}
