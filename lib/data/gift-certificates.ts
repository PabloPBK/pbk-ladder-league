export const giftCertificatePath = "/admin/gift-certificates";
export const giftMessageMaxLength = 120;
export const giftCertificateFacility = "lynnwood";

export type GiftCertificateSummary = {
  pending_count: number;
  outstanding_gift_cents: number;
  outstanding_club_credit_cents: number;
};

export type GiftVerificationStatus = "pending" | "open" | "redeemed" | "void";

export type GiftVerification = {
  verification_status: GiftVerificationStatus;
  verification_version: number;
  remaining_gift_cents: number | null;
  remaining_club_credit_cents?: number | null;
};

export type GiftCertificate = GiftVerification & {
  id: string;
  certificate_number: number;
  podplay_receipt: string;
  amount_cents: number;
  purchaser: string | null;
  recipient: string | null;
  gift_message: string | null;
  issued_at: string;
};

export function certificateNumber(value: number) {
  return String(value);
}

export function certificateValue(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

export function certificateDate(issuedAt: string) {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "America/Los_Angeles",
  }).format(new Date(issuedAt));
}

export function giftCertificateInput(form: FormData) {
  const receipt = String(form.get("receipt") ?? "").trim();
  if (!receipt || receipt.length > 80 || /[\p{Cc}\p{Cf}]/u.test(receipt)) {
    return { error: "Enter the PodPlay receipt number (up to 80 characters)." } as const;
  }
  const amount = String(form.get("amount") ?? "").trim();
  const amountCents = parseCents(amount);
  if (amountCents === null || amountCents < 1) return { error: "Enter a gift value greater than $0 with up to two decimal places." } as const;
  const purchaser = String(form.get("purchaser") ?? "").trim();
  const recipient = String(form.get("recipient") ?? "").trim();
  if ([purchaser, recipient].some(name => name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name))) {
    return { error: "Names must be at most 80 characters and entered on one line." } as const;
  }
  const message = String(form.get("message") ?? "").trim();
  if (message.length > giftMessageMaxLength || /[\p{Cc}\u2028\u2029]/u.test(message)) {
    return { error: `Enter a gift message of up to ${giftMessageMaxLength} characters on one line.` } as const;
  }
  return { receipt, amountCents, purchaser: purchaser || null, recipient: recipient || null, message: message || null } as const;
}

export type HistoricalGiftCertificate = GiftVerification & {
  certificate_number: number;
  purchaser: string | null;
  recorded_gift_cents: number;
  recorded_club_credit_cents: number;
  source_page: number;
  source_exception: boolean;
  notes: string | null;
};

function parseCents(value: string) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value);
  return match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : null;
}

export function giftVerificationInput(form: FormData, historical: boolean) {
  const status = form.get("status");
  if (status !== "open" && status !== "redeemed" && status !== "void") {
    return { error: "Choose Outstanding, Redeemed, or Void." } as const;
  }
  if (status !== "open") return { status, giftCents: 0, creditCents: 0 } as const;
  const amount = String(form.get("giftBalance") ?? "").trim();
  const credit = String(form.get("creditBalance") ?? "").trim();
  const giftCents = parseCents(amount);
  const creditCents = historical && credit ? parseCents(credit) : 0;
  if (giftCents === null || creditCents === null) {
    return { error: "Enter nonnegative balances in dollars with up to two decimal places." } as const;
  }
  if (giftCents + creditCents === 0) return { error: "An outstanding certificate needs a remaining balance above $0." } as const;
  return { status, giftCents, creditCents } as const;
}
