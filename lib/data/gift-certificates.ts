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
  redeemed_unknown_count?: number;
  void_count: number;
  sales_value: number;
  sales_count: number;
  sales_unknown_count: number;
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
  kind: "issued" | "historical" | "archive";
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
  historical_register?: {
    reference: string; source: string; source_entry: string | null; source_date: string | null;
    source_notes: string | null; recorded_base_cents: number | null; recorded_credit_cents: number | null;
    recorded_redeemed_cents: number | null; redeemed_value_cents: number | null; version: number;
  };
};

export function giftMatches(row: GiftCertificate & Partial<GiftLookupRecord>, query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return false;
  return row.certificate_number === giftCertificateSearchNumber(term) ||
    (!!row.historical_register && term.replace(/^(?:#|gc-)\s*/i, "") === row.historical_register.reference) ||
    [row.purchaser, row.recipient, row.organization, row.podplay_receipt, row.historical_redemption_customer, row.historical_register?.source_entry, row.transaction_reference, row.historical_redemption_reference].some(value => value?.toLowerCase().includes(term));
}

export function summarizeGiftCertificates(rows: GiftLookupRecord[]): GiftCertificateSummary {
  const active = rows.filter(row => row.verification_status === "open" && !row.needs_review);
  const pending = rows.filter(row => row.verification_status === "pending");
  const redeemed = rows.filter(row => row.verification_status === "redeemed");
  const sum = (items: GiftLookupRecord[]) => items.reduce((total, item) => total + item.amount_cents, 0);
  const sales = summarizeRecordedCertificateValue(rows);
  return { active_count: active.length, outstanding_gift_cents: sum(active), outstanding_club_credit_cents: 0,
    pending_count: pending.length, pending_value: sum(pending), redeemed_count: redeemed.length, redeemed_value: redeemed.reduce((total,row)=>total+(giftRedeemedValue(row)??0),0),
    redeemed_unknown_count: redeemed.filter(row=>giftRedeemedValue(row)===null).length,
    void_count: rows.filter(row => row.verification_status === "void").length,
    sales_value: sales.value, sales_count: sales.count, sales_unknown_count: sales.unknownCount, review_count: rows.filter(row => row.needs_review || row.redemption_state === "reserved").length };
}

export type GiftRegisterRecord = {
  certificate_reference: string; purchaser: string|null; recorded_base_cents: number|null;
  recorded_credit_cents: number|null; recorded_redeemed_cents: number|null; source_name: string;
  source_entry: string|null; source_date: string|null; source_notes: string|null;
  redeemed_value_cents: number|null; redemption_date: string|null; customer_name: string|null;
  employee_name: string|null; podplay_account: string|null; transaction_reference: string|null;
  notes: string|null; version: number; updated_at: string;
};

export function giftRedeemedValue(row: GiftLookupRecord): number|null {
  if (row.redemption_state === "completed") return row.redemption_value;
  if (row.historical_register) return row.historical_register.redeemed_value_cents;
  return row.amount_cents > 0 ? row.amount_cents : null;
}

export function giftLookupCertificateValue(row: GiftLookupRecord): string {
  if (row.kind === "archive" && row.historical_register?.recorded_base_cents == null) return "Not recorded separately";
  return certificateValue(row.amount_cents);
}


// A historical register-only record may have an unsplit value (including historical
// promotional credit) rather than a separate face value. Preserve that recorded total;
// never count a matched historical record twice or treat a redemption as a new sale.
export function giftRecordedCertificateValue(row: GiftCertificate | GiftLookupRecord): number | null {
  if ("kind" in row && row.kind === "archive") {
    return row.historical_register?.recorded_redeemed_cents ?? row.historical_register?.redeemed_value_cents ?? null;
  }
  return row.amount_cents > 0 ? row.amount_cents : null;
}

export function summarizeRecordedCertificateValue(rows: GiftCertificate[]) {
  const included = rows.filter(row => row.verification_status !== "void" && !isGiftTrainingReceipt(row.podplay_receipt));
  return {
    count: included.length,
    value: included.reduce((sum,row)=>sum+(giftRecordedCertificateValue(row)??0),0),
    unknownCount: included.filter(row=>giftRecordedCertificateValue(row)===null).length,
  };
}

// One certificate, one result: overlap with a previously imported inventory row keeps its
// current sale details and ledger. Register-only entries can never be used as active certificates.
export function mergeGiftRedemptionRegister(records: GiftLookupRecord[], register: GiftRegisterRecord[]): GiftLookupRecord[] {
  const rows = new Map(records.map(row=>[row.id,row]));
  const existing = new Map(records.filter(row=>row.kind==="historical").map(row=>[String(row.certificate_number),row]));
  const issued = new Set(records.filter(row=>row.kind==="issued").map(row=>String(row.certificate_number)));
  for(const source of register) {
    const reference=source.certificate_reference;
    const current=existing.get(reference);
    const historical_register={reference,source:source.source_name,source_entry:source.source_entry,
      source_date:source.source_date,source_notes:source.source_notes,recorded_base_cents:source.recorded_base_cents,
      recorded_credit_cents:source.recorded_credit_cents,recorded_redeemed_cents:source.recorded_redeemed_cents,
      redeemed_value_cents:source.redeemed_value_cents,version:source.version};
    const base: GiftLookupRecord = current ?? {
      id:"archive-"+reference, kind:"archive", certificate_number:Number(reference), amount_cents:source.recorded_base_cents??0,
      purchaser:source.purchaser, recipient:null, organization:null, podplay_receipt:null, gift_message:null,
      issued_at:source.updated_at, sale_date:null, notes:null, verification_status:"redeemed", verification_version:0,
      remaining_gift_cents:null, needs_review:false, redemption_state:null, redemption_employee:null, redemption_date:null,
      redemption_value:null, podplay_account:null, transaction_reference:null, redemption_notes:null,
    };
    const conflict=base.verification_status !== "redeemed" || issued.has(reference) ||
      (base.redemption_state === "completed" && base.redemption_value !== source.redeemed_value_cents);
    rows.set(base.id,{ ...base, historical_register, needs_review:base.needs_review||conflict,
      historical_redemption_date:source.redemption_date,
      historical_redemption_customer:source.customer_name,
      historical_redemption_employee:source.employee_name,
      historical_redemption_account:source.podplay_account,
      historical_redemption_reference:source.transaction_reference,
      historical_redemption_notes:source.notes,
      historical_redemption_version:source.version,
    });
    // A colliding issued certificate must not be redeemed off the historical evidence.
    for (const row of records) if(row.kind==="issued"&&String(row.certificate_number)===reference) rows.set(row.id,{...row,needs_review:true});
  }
  return [...rows.values()].sort((a,b)=>a.certificate_number-b.certificate_number||a.kind.localeCompare(b.kind));
}
