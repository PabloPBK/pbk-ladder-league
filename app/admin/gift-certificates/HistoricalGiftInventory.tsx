"use client";

import { useState } from "react";
import { certificateValue, giftCertificateSearchNumber, type HistoricalGiftCertificate } from "@/lib/data/gift-certificates";

import { GiftVerificationEditor, GiftVerificationSummary } from "./GiftVerificationEditor";

const pageSize = 15;
export function HistoricalGiftInventory({ records: initialRecords, className, lookupTerm, balance, hiddenByFilters }: {
  records: HistoricalGiftCertificate[];
  className: string;
  lookupTerm: string;
  balance: string;
  hiddenByFilters: boolean;
}) {
  const [records, setRecords] = useState(initialRecords);
  const [saved, setSaved] = useState<number | null>(null);
  const [pagination, setPagination] = useState({ term: "", balance: "", page: 0 });
  const term = lookupTerm.trim().toLowerCase();
  const number = giftCertificateSearchNumber(term);
  const matches = hiddenByFilters ? [] : records.filter(row =>
    (!term || row.certificate_number === number || row.purchaser?.toLowerCase().includes(term))
    && (!balance || row.verification_status === balance));
  const page = pagination.term === term && pagination.balance === balance
    ? Math.min(pagination.page, Math.max(0, Math.ceil(matches.length / pageSize) - 1)) : 0;
  const start = page * pageSize;
  const visible = matches.slice(start, start + pageSize);
  const pending = records.filter(row => row.verification_status === "pending").length;

  return (
    <section className={className} aria-labelledby="historical-gift-inventory">
      <h2 id="historical-gift-inventory" className="text-lg font-bold">Historical certificate inventory</h2>
      <p className="mt-1 text-sm text-[#b4c5db]">{records.length} recorded · {pending} pending PodPlay verification</p>
      {saved !== null && <p role="status" className="mt-2 text-sm text-green-200">Certificate #{saved} updated.</p>}
      {records.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
              <thead className="text-[#b4c5db]">
                <tr className="border-b border-[#33465d]">
                  <th scope="col" className="py-2 pr-3">Certificate</th>
                  <th scope="col" className="py-2 pr-3">Purchaser or organization</th>
                  <th scope="col" className="py-2 pr-3">Recorded gift value</th>
                  <th scope="col" className="py-2 pr-3">Recorded club credit</th>
                  <th scope="col" className="py-2">PodPlay status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#33465d]">
                {visible.map(row => (
                  <tr key={row.certificate_number} className="align-top">
                    <th scope="row" className="space-y-1.5 py-3 pr-3 font-semibold">
                      <p>#{row.certificate_number}</p>
                      <GiftVerificationEditor kind="historical" record={row} onSaved={verification => {
                        setRecords(current => current.map(item => item.certificate_number === row.certificate_number
                          ? { ...item, ...verification } : item));
                        setSaved(row.certificate_number);
                      }} />
                    </th>
                    <td className="py-3 pr-3">
                      {row.purchaser ?? "Unknown"}
                      {row.notes && (
                        <details className="mt-1 max-w-64 text-[#b4c5db]">
                          <summary className="cursor-pointer">{row.source_exception ? "Reconciliation exception" : "Register notes"}</summary>
                          <p className="mt-1">{row.notes} (page {row.source_page})</p>
                        </details>
                      )}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3">{certificateValue(row.recorded_gift_cents)}</td>
                    <td className="whitespace-nowrap py-3 pr-3">{certificateValue(row.recorded_club_credit_cents)}</td>
                    <td className="py-3"><GiftVerificationSummary record={row} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matches.length === 0 ? <p role="status" className="mt-3 text-sm text-[#b4c5db]">No historical certificates matched your search.</p> : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p aria-live="polite" className="text-[#b4c5db]">Showing {start + 1}–{start + visible.length} of {matches.length}</p>
              {matches.length > pageSize && (
                <div className="flex gap-2">
                  <button type="button" className="rounded-lg border border-[#50637c] px-3 py-2 disabled:opacity-50"
                    disabled={page === 0} onClick={() => setPagination({ term, balance, page: page - 1 })}>Previous</button>
                  <button type="button" className="rounded-lg border border-[#50637c] px-3 py-2 disabled:opacity-50"
                    disabled={start + pageSize >= matches.length} onClick={() => setPagination({ term, balance, page: page + 1 })}>Next</button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
