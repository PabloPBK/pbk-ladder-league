import { certificateDate, certificateValue, giftCertificateSaleDate, giftCertificateSearchNumber,
  isGiftTrainingReceipt, type GiftCertificate, type GiftVerificationStatus } from "./gift-certificates";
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

export function filterGiftSales(records: GiftCertificate[], filters: GiftSalesFilters) {
  const term = filters.query.toLowerCase();
  const number = giftCertificateSearchNumber(term);
  return records.filter(row => {
    if (isGiftTrainingReceipt(row.podplay_receipt)) return false;
    if (term && row.certificate_number !== number
      && !row.podplay_receipt?.toLowerCase().includes(term)
      && !row.purchaser?.toLowerCase().includes(term)
      && !row.recipient?.toLowerCase().includes(term)) return false;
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
  const total = sales.reduce((sum, row) => sum + row.amount_cents, 0);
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
        title: individual ? "Internal Gift Certificate Sales Record" : "Internal Gift Certificate Sales Report",
        headers: ["Field", "Value"],
        rows: [
          ["Report date", certificateDate(now.toISOString())],
          ["Reporting period", reportingPeriod],
          ["Total certificates sold", sales.length],
          ["Total original sales value", certificateValue(total)],
        ],
      },
      {
        title: "Sales details",
        columnWidths: [0.10, 0.155, 0.105, 0.145, 0.12, 0.11, 0.115, 0.15],
        headers: ["Cert. no.", "Purchaser", "Original value", "PodPlay receipt", "Sold by", "Entered by", "Sale date", "Balance status"],
        rows: sales.map(row => [row.certificate_number, row.purchaser ?? "Unknown", certificateValue(row.amount_cents),
          row.podplay_receipt ?? "Pending receipt verification", row.sold_by_name ?? "Unknown", row.entered_by_name ?? "Unknown",
          giftCertificateSaleDate(row), giftBalanceLabels[row.verification_status]]),
      },
    ],
  };
}
