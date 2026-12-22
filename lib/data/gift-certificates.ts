export const giftCertificatePath = "/admin/gift-certificates";
export const giftCertificateFacility = "lynnwood";

export type GiftCertificate = {
  id: string;
  certificate_number: number;
  podplay_receipt: string;
  amount_cents: number;
  purchaser: string | null;
  recipient: string | null;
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
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(amount);
  const amountCents = match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : 0;
  if (amountCents < 1) return { error: "Enter a gift value greater than $0 with up to two decimal places." } as const;
  const purchaser = String(form.get("purchaser") ?? "").trim();
  const recipient = String(form.get("recipient") ?? "").trim();
  if ([purchaser, recipient].some(name => name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name))) {
    return { error: "Names must be at most 80 characters and entered on one line." } as const;
  }
  return { receipt, amountCents, purchaser: purchaser || null, recipient: recipient || null } as const;
}

export type HistoricalGiftCertificate = {
  certificate_number: number;
  purchaser: string | null;
  recorded_gift_cents: number;
  recorded_club_credit_cents: number;
  verification_status: "pending" | "open" | "redeemed" | "void";
  source_page: number;
  source_exception: boolean;
  notes: string | null;
};
