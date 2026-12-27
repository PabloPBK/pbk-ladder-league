export const giftTrainingReceipt = "TRAINING-0000";
export const giftCertificatePath = "/admin/gift-certificates";
export const giftMessageMaxLength = 120;
export const giftCertificateFacility = "lynnwood";

export type GiftCertificateSummary = {
  pending_count: number;
  outstanding_gift_cents: number;
  outstanding_club_credit_cents: number;
  pending_value: number;
  active_count: number;
  redeemed_count: number;
  redeemed_value: number;
  void_count: number;
  sales_value: number;
  review_count: number;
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
  podplay_receipt: string | null;
  sold_by_employee_id?: string | null;
  sold_by_name?: string | null;
  entered_by_name?: string | null;
  sale_date?: string | null;
  sales_version?: number;
  amount_cents: number;
  purchaser: string | null;
  recipient: string | null;
  gift_message: string | null;
  issued_at: string;
};

export type GiftSalesEmployee = { id: string; display_name: string };

export function isGiftTrainingReceipt(value: string | null | undefined) {
  return value?.trim().toUpperCase() === giftTrainingReceipt;
}

export function giftCertificateSearchNumber(value: string) {
  const match = /^(?:#|gc-)?\s*0*(\d{1,10})$/i.exec(value.trim());
  return match && Number(match[1]) <= 2147483647 ? Number(match[1]) : null;
}

export function giftCertificateSaleDate(row: GiftCertificate) {
  if (isGiftTrainingReceipt(row.podplay_receipt)) return certificateDate(row.issued_at);
  return row.sale_date ? certificateDate(row.sale_date + "T20:00:00Z")
    : row.sale_date === undefined ? certificateDate(row.issued_at) : "Date unavailable";
}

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

export type GiftLookupRecord = GiftCertificate & {
  kind: "issued" | "historical";
  organization: string | null;
  notes: string | null;
  needs_review: boolean;
  redemption_state: "reserved" | "completed" | null;
  redemption_employee: string | null;
  redemption_date: string | null;
  redemption_value: number | null;
  podplay_account: string | null;
  transaction_reference: string | null;
  redemption_notes: string | null;
  historical_redemption_date?: string | null;
  historical_redemption_customer?: string | null;
  historical_redemption_employee?: string | null;
  historical_redemption_account?: string | null;
  historical_redemption_reference?: string | null;
  historical_redemption_notes?: string | null;
  historical_redemption_version?: number;
};

export function giftMatches(row: GiftLookupRecord, query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return false;
  return row.certificate_number === giftCertificateSearchNumber(term) ||
    [row.purchaser, row.recipient, row.organization, row.podplay_receipt, row.historical_redemption_customer, row.transaction_reference, row.historical_redemption_reference].some(value => value?.toLowerCase().includes(term));
}

export function summarizeGiftCertificates(rows: GiftLookupRecord[]): GiftCertificateSummary {
  const active = rows.filter(row => row.verification_status === "open" && !row.needs_review);
  const pending = rows.filter(row => row.verification_status === "pending");
  const redeemed = rows.filter(row => row.verification_status === "redeemed");
  const sum = (items: GiftLookupRecord[]) => items.reduce((total, item) => total + item.amount_cents, 0);
  return { active_count: active.length, outstanding_gift_cents: sum(active), outstanding_club_credit_cents: 0,
    pending_count: pending.length, pending_value: sum(pending), redeemed_count: redeemed.length, redeemed_value: sum(redeemed),
    void_count: rows.filter(row => row.verification_status === "void").length,
    sales_value: sum(rows.filter(row => row.kind === "issued")), review_count: rows.filter(row => row.needs_review || row.redemption_state === "reserved").length };
}
