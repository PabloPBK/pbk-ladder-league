import { certificateDate, certificateValue, giftCertificateSaleDate,
  giftMatches, giftRecordedCertificateValue, summarizeRecordedCertificateValue, isGiftTrainingReceipt, type GiftCertificate, type GiftVerificationStatus } from "./gift-certificates";
import type { SessionReport } from "./session-report";

export const giftBalanceLabels: Record<GiftVerificationStatus, string> = {
  pending: "Pending Verification",
  open: "Active",
  redeemed: "Redeemed",
  void: "Voided",
};

export type GiftSalesFilters = {
  query: string;
  employee: string;
  from: string;
  to: string;
  receipt: string;
  balance: string;
};

export function filterGiftSales<T extends GiftCertificate>(records: T[], filters: GiftSalesFilters): T[] {
  const term = filters.query.trim().toLowerCase();
  return records.filter(row => {
    if (isGiftTrainingReceipt(row.podplay_receipt)) return false;
    if (term && !giftMatches(row,term)) return false;
    if (filters.employee && row.sold_by_name !== filters.employee && row.entered_by_name !== filters.employee) return false;
    if (filters.receipt && (row.podplay_receipt ? "recorded" : "pending") !== filters.receipt) return false;
    if (filters.balance && row.verification_status !== filters.balance) return false;
    if (filters.from && (!row.sale_date || row.sale_date < filters.from)) return false;
    if (filters.to && (!row.sale_date || row.sale_date > filters.to)) return false;
    return true;
  });
}

export function giftSalesReport(
  records: GiftCertificate[],
  period: Pick<GiftSalesFilters, "from" | "to">,
  individual = false,
  now = new Date(),
): SessionReport {
  const sales = records.filter(row => !isGiftTrainingReceipt(row.podplay_receipt));
  const totals = summarizeRecordedCertificateValue(sales);
  const archivedIndividual=individual&&sales.length===1&&"kind" in sales[0]&&sales[0].kind==="archive";
  const originalIndividual=individual&&!archivedIndividual;
  const recordedValue=(row:GiftCertificate)=> {
    const value=giftRecordedCertificateValue(row);
    return value===null?"Not recorded":certificateValue(value);
  };
  const showDate = (date: string) => certificateDate(date + "T20:00:00Z");
  let reportingPeriod = "All sale dates (including unknown dates)";
  if (period.from && period.to) reportingPeriod = `${showDate(period.from)} through ${showDate(period.to)}`;
  else if (period.from) reportingPeriod = `From ${showDate(period.from)}`;
  else if (period.to) reportingPeriod = `Through ${showDate(period.to)}`;
  else if (individual) reportingPeriod = "Sale date unavailable";
  return {
    title: "Pickleball Kingdom Lynnwood",
    filename: individual ? `Gift-certificate-${sales[0]?.certificate_number}-sales-record` : "Lynnwood-gift-certificate-sales",
    sections: [
      {
        title: originalIndividual ? "Internal Gift Certificate Sales Record" : individual ? "Internal Historical Certificate Record" : "Internal Gift Certificate Value Report",
        headers: ["Field", "Value"],
        rows: [
          ["Report date", certificateDate(now.toISOString())],
          ["Reporting period", reportingPeriod],
          ...(originalIndividual ? [
            ["Total certificates sold", sales.length], ["Total original sales value", certificateValue(sales.reduce((sum,row)=>sum+row.amount_cents,0))]
          ] : [
            ["Certificates (non-void)", totals.count], ["Total recorded certificate value", certificateValue(totals.value)],
            ["Voided certificates (excluded from total)", sales.filter(row=>row.verification_status==="void").length],
            ...(totals.unknownCount ? [["Unrecorded certificate values (excluded)",totals.unknownCount]] : []),
            ["Value basis", "Historical and newly issued certificates; register-only totals may include promotions or donations. Not verified cash receipts."]
          ]),
        ],
      },
      {
        title: "Sales details",
        columnWidths: [0.10, 0.155, 0.105, 0.145, 0.12, 0.11, 0.115, 0.15],
        headers: ["Cert. no.", "Purchaser", originalIndividual ? "Original value" : "Recorded value", "PodPlay receipt", "Sold by", "Entered by", "Sale date", "Balance status"],
        rows: sales.map(row => [row.certificate_number, row.purchaser ?? "Unknown", originalIndividual ? certificateValue(row.amount_cents) : recordedValue(row),
          row.podplay_receipt ?? (originalIndividual ? "Pending receipt verification" : "Not recorded"), row.sold_by_name ?? "Unknown", row.entered_by_name ?? "Unknown",
          giftCertificateSaleDate(row), !originalIndividual && "needs_review" in row && row.needs_review ? giftBalanceLabels[row.verification_status]+" (review)" : giftBalanceLabels[row.verification_status]]),
      },
    ],
  };
}
