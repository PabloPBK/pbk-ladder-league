"use client";

import { useRef, useState, type FormEvent } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { certificateNumber, certificateValue, giftCertificateSaleDate, giftMessageMaxLength, isGiftTrainingReceipt, type GiftCertificate, type GiftCertificateSummary, type GiftSalesEmployee, type HistoricalGiftCertificate } from "@/lib/data/gift-certificates";
import { issueGiftCertificate, saveGiftSaleCorrection } from "./actions";
import { GiftCertificate as PrintableCertificate } from "./GiftCertificate";
import { GiftVerificationEditor, GiftVerificationSummary } from "./GiftVerificationEditor";
import { HistoricalGiftInventory } from "./HistoricalGiftInventory";
import { filterGiftSales, giftSalesReport, giftBalanceLabels, type GiftSalesFilters } from "@/lib/data/gift-sales-report";
import styles from "./gift-certificate.module.css";

const panel = "rounded-2xl border border-[#33465d] bg-[#152237] p-5 sm:p-6";
const field = "min-w-0 rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";
const button = "rounded-lg bg-pbk-gold px-4 py-2.5 font-bold text-[#111e32] hover:brightness-110 disabled:opacity-60";
const secondary = "rounded-lg border border-[#50637c] px-4 py-2.5 font-semibold text-white hover:bg-[#25354c] disabled:opacity-60";

export function GiftCertificateWorkspace({ initialRecords, historicalRecords, summary, employees, defaultSeller, canCorrect }: {
  initialRecords: GiftCertificate[];
  historicalRecords: HistoricalGiftCertificate[];
  summary: GiftCertificateSummary;
  employees: GiftSalesEmployee[];
  defaultSeller: string;
  canCorrect: boolean;
}) {
  const [training, setTraining] = useState(false);
  const [records, setRecords] = useState(initialRecords);
  const [certificate, setCertificate] = useState<GiftCertificate | null>(null);
  const [showPurchaser, setShowPurchaser] = useState(false);
  const [printError, setPrintError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [verified, setVerified] = useState<number | null>(null);
  const [filters, setFilters] = useState<GiftSalesFilters>({ query: "", employee: "", from: "", to: "", balance: "", receipt: "" });
  const [inventoryPage, setInventoryPage] = useState(0);
  const [savingCorrection, setSavingCorrection] = useState(false);
  const matches = filterGiftSales(records, filters);
  const sellerNames = Array.from(new Set([...employees.map(employee => employee.display_name),
    ...records.flatMap(row => [row.sold_by_name, row.entered_by_name]).filter((name): name is string => Boolean(name))]))
    .sort((a, b) => a.localeCompare(b));
  const pageSize = 15;
  const page = Math.min(inventoryPage, Math.max(0, Math.ceil(matches.length / pageSize) - 1));
  const issueForm = useRef<HTMLFormElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const requestId = useRef<string | null>(null);
  const issueInProgress = useRef(false);

  function openPreview(next: GiftCertificate) {
    setShowPurchaser(false);
    setPrintError("");
    setCertificate(next);
    requestAnimationFrame(() => preview.current?.focus());
  }

  async function openPdf(build: () => Promise<ArrayBuffer>, report = false) {
    if (printing) return;
    const setError = report ? setLookupError : setPrintError;
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setError("Allow pop-ups for this site, then try opening the print PDF again.");
      return;
    }
    tab.opener = null;
    setError("");
    setPrinting(true);
    try {
      const pdf = await build();
      if (!tab.closed) {
        const url = URL.createObjectURL(new Blob([pdf], { type: "application/pdf" }));
        tab.location.replace(url);
        const checkTab = window.setInterval(() => {
          if (!tab.closed) return;
          window.clearInterval(checkTab);
          URL.revokeObjectURL(url);
        }, 5000);
      }
    } catch {
      tab.close();
      setError("The PDF could not be opened. Try again.");
    } finally {
      setPrinting(false);
    }
  }

  function printCertificate() {
    if (!certificate) return;
    return openPdf(async () => {
        const logo = new window.Image();
        logo.src = "/pbk-logo.png";
        const [{ buildGiftCertificatePdf }] = await Promise.all([
          import("@/lib/data/gift-certificate-pdf"),
          logo.decode(),
        ]);
        return buildGiftCertificatePdf(certificate, showPurchaser, logo);
    });
  }

  function printSales(rows: GiftCertificate[], individual = false) {
    return openPdf(async () => {
      const [{ buildSessionPdf }, logo] = await Promise.all([
        import("@/lib/data/session-report-pdf"),
        fetch("/pbk-logo.png").then(response => response.ok ? response.arrayBuffer() : undefined).catch(() => undefined),
      ]);
      const period = individual ? { from: rows[0].sale_date ?? "", to: rows[0].sale_date ?? "" } : filters;
      return buildSessionPdf(giftSalesReport(rows, period, individual), logo);
    }, true);
  }

  async function issue(allowRepeat = false) {
    if (!issueForm.current || issueInProgress.current) return;
    issueInProgress.current = true;
    setIssuing(true);
    setIssueError("");
    try {
      requestId.current ??= crypto.randomUUID();
      const result = await issueGiftCertificate(new FormData(issueForm.current), requestId.current, allowRepeat);
      if ("error" in result) setIssueError(result.error);
      else if ("duplicate" in result) setDuplicate(true);
      else {
        if (!isGiftTrainingReceipt(result.certificate.podplay_receipt)) setRecords(current => [result.certificate, ...current.filter(row => row.id !== result.certificate.id)]);
        issueForm.current.reset();
        setTraining(false);
        requestId.current = null;
        setDuplicate(false);
        openPreview(result.certificate);
      }
    } catch {
      setIssueError("The response was interrupted. Submit the same details again to recover the certificate.");
    } finally {
      issueInProgress.current = false;
      setIssuing(false);
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const from = String(form.get("from") ?? "");
    const to = String(form.get("to") ?? "");
    if (from && to && from > to) {
      setLookupError("The end date must be on or after the start date.");
      return;
    }
    setLookupError("");
    setInventoryPage(0);
    setFilters({
      query: String(form.get("query") ?? "").trim(),
      employee: String(form.get("employee") ?? ""),
      receipt: String(form.get("receipt") ?? ""),
      balance: String(form.get("balance") ?? ""), from, to,
    });
  }

  async function correct(event: FormEvent<HTMLFormElement>, row: GiftCertificate) {
    event.preventDefault();
    setSavingCorrection(true);
    setLookupError("");
    setVerified(null);
    try {
      const result = await saveGiftSaleCorrection(row.certificate_number, row.sales_version ?? 0, new FormData(event.currentTarget));
      if ("error" in result) setLookupError(result.error);
      else {
        setRecords(current => current.map(item => item.id === row.id ? result.certificate : item));
        setCertificate(current => current?.id === row.id ? result.certificate : current);
        setVerified(row.certificate_number);
      }
    } catch {
      setLookupError("The sale details could not be saved. Refresh the page and try again.");
    } finally {
      setSavingCorrection(false);
    }
  }

  return (
    <AppLayout title="Gift Certificates" description="Lynnwood · Create a printable gift certificate after payment in PodPlay."
      backLink={{ href: "/admin/programs/facility", label: "Facility Operations" }}>
      <div className="mx-auto max-w-5xl space-y-6">
        <section aria-label="Lynnwood gift certificate summary">
          <dl className="grid gap-3 sm:grid-cols-3" aria-live="polite">
            <div className={panel}>
              <dt className="text-sm font-semibold text-[#b4c5db]">Pending verification</dt>
              <dd className="mt-2 text-2xl font-bold text-pbk-gold">{summary.pending_count.toLocaleString("en-US")}</dd>
            </div>
            <div className={panel}>
              <dt className="text-sm font-semibold text-[#b4c5db]">Outstanding gift certificate balance</dt>
              <dd className="mt-2 text-2xl font-bold">{certificateValue(summary.outstanding_gift_cents)}</dd>
            </div>
            <div className={panel}>
              <dt className="text-sm font-semibold text-[#b4c5db]">Outstanding club credit</dt>
              <dd className="mt-2 text-2xl font-bold">{certificateValue(summary.outstanding_club_credit_cents)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-sm text-[#b4c5db]">Outstanding totals include only balances verified in PodPlay.</p>
        </section>

        <div className={panel}>
          <h2 className="text-lg font-bold">Create a certificate</h2>
          <form ref={issueForm} className="mt-4 space-y-4" onSubmit={event => { event.preventDefault(); void issue(); }}
            onChange={() => { requestId.current = null; setDuplicate(false); setIssueError(""); }}>
            <fieldset disabled={issuing} className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-semibold">PodPlay receipt number
                <input className={field} name="receipt" onChange={event => setTraining(isGiftTrainingReceipt(event.target.value))} required maxLength={80} autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Gift value in USD
                <input className={field} name="amount" required inputMode="decimal" placeholder="50.00" maxLength={10}
                  pattern="[0-9]{1,7}(\.[0-9]{1,2})?" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Sold by
                <select className={field} name="soldBy" required={!training} defaultValue={defaultSeller}>
                  <option value="">Select the employee who sold the certificate</option>
                  {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.display_name}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Purchaser name (optional)
                <input className={field} name="purchaser" maxLength={80} autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Recipient name (optional)
                <input className={field} name="recipient" maxLength={80} autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold sm:col-span-2">Gift message (optional)
                <input className={field} name="message" maxLength={giftMessageMaxLength}
                  placeholder="Happy Birthday!" autoComplete="off" />
              </label>
            </fieldset>
            {training && <p role="status" className="rounded-lg border border-yellow-400 p-3 font-bold text-yellow-200">TRAINING MODE — no real certificate or financial record will be created.</p>}
            {issueError && <p role="alert" className="rounded-lg border border-red-400/50 p-3 text-sm text-red-200">{issueError}</p>}
            {duplicate ? (
              <div className="space-y-3 rounded-lg border border-pbk-gold/60 p-4 text-sm">
                <p role="alert">This PodPlay receipt already has a certificate. Search below to reprint it, or create another only if the receipt covers a separate certificate.</p>
                <button type="button" disabled={issuing} className={button} onClick={() => void issue(true)}>
                  {issuing ? "Creating…" : "Create another for this receipt"}
                </button>
              </div>
            ) : (
              <button type="submit" className={button} disabled={issuing}>{issuing ? "Creating…" : "Create certificate"}</button>
            )}
          </form>
        </div>

        {certificate && (
          <section ref={preview} tabIndex={-1} className={`${panel} ${styles.preview}`} aria-label="Certificate ready to print">
            <div className={styles.previewHeader}>
              <div>
                <h2 className="text-lg font-bold">Certificate preview</h2>
                <p className="mt-1 text-sm text-[#b4c5db]">{isGiftTrainingReceipt(certificate.podplay_receipt) ? "Training only — not valid for redemption." : "Match the value to the receipt, then stamp and initial the printed certificate."}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {certificate.purchaser && (
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input type="checkbox" className="h-4 w-4 accent-yellow-400" checked={showPurchaser}
                      onChange={event => setShowPurchaser(event.target.checked)} />
                    Show purchaser name on certificate
                  </label>
                )}
                <button type="button" className={button} disabled={printing} onClick={() => void printCertificate()}>
                  {printing ? "Opening PDF…" : "Print certificate"}
                </button>
              </div>
            </div>
            {printError && <p role="alert" className="mb-3 text-sm text-red-200">{printError}</p>}
            <PrintableCertificate certificate={certificate} showPurchaser={showPurchaser} />
          </section>
        )}

        <section className={panel} aria-labelledby="gift-certificate-lookup">
          <h2 id="gift-certificate-lookup" className="text-lg font-bold">Find a gift certificate</h2>
          <form onSubmit={search} className="mt-4 space-y-3">
            <label className="grid gap-1.5 text-sm font-semibold">
              Certificate number, PodPlay receipt, or purchaser name
              <input className={field} name="query" type="search" maxLength={80} autoComplete="off" />
            </label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="grid gap-1.5 text-sm font-semibold">Sold or entered by
                <select className={field} name="employee">
                  <option value="">All employees</option>
                  {sellerNames.map(name => <option key={name}>{name}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Receipt verification
                <select className={field} name="receipt">
                  <option value="">Any status</option>
                  <option value="pending">Pending verification</option>
                  <option value="recorded">Receipt on file</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Balance status
                <select className={field} name="balance">
                  <option value="">Any status</option>
                  {Object.entries(giftBalanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Sale date from
                <input className={field} name="from" type="date" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Sale date through
                <input className={field} name="to" type="date" />
              </label>
            </div>
            <button type="submit" className={secondary}>Search</button>
          </form>
          {verified !== null && <p role="status" className="mt-3 text-sm text-green-200">Certificate #{verified} updated.</p>}
          {lookupError && <p role="alert" className="mt-3 text-sm text-red-200">{lookupError}</p>}
          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">PBKNW-issued sales · {matches.length}</h3>
              <button type="button" className={secondary} disabled={!matches.length || printing} onClick={() => void printSales(matches)}>
                Print Sales Report
              </button>
            </div>
            {matches.length ? (
              <ul className="mt-2 divide-y divide-[#33465d]">
                {matches.slice(page * pageSize, (page + 1) * pageSize).map(row => (
                  <li key={row.id} className="space-y-2 py-4">
                    <p className="font-semibold">#{certificateNumber(row.certificate_number)} · {certificateValue(row.amount_cents)}{row.purchaser && " · " + row.purchaser}</p>
                    <dl className="grid gap-2 text-sm text-[#b4c5db] sm:grid-cols-2">
                      <div><dt>Sold by</dt><dd className="text-white">{row.sold_by_name ?? "Unknown"}</dd></div>
                      <div><dt>Entered by</dt><dd className="text-white">{row.entered_by_name ?? "Unknown"}</dd></div>
                      <div><dt>PodPlay receipt</dt><dd className="break-all text-white">{row.podplay_receipt ?? "Pending receipt verification"}</dd></div>
                      <div><dt>Sale date</dt><dd className="text-white">{giftCertificateSaleDate(row)}</dd></div>
                    </dl>
                    <div className="text-sm"><GiftVerificationSummary record={row} /></div>
                    <div className="flex flex-wrap gap-2">
                      <GiftVerificationEditor kind="issued" record={row} onSaved={verification => {
                        setRecords(current => current.map(item => item.id === row.id ? { ...item, ...verification } : item));
                        setVerified(row.certificate_number);
                      }} />
                      <button type="button" className={secondary} onClick={() => openPreview(row)}
                        aria-label={`Preview ${certificateNumber(row.certificate_number)} for reprint`}>Preview / Reprint</button>
                      <button type="button" className={secondary} disabled={printing} onClick={() => void printSales([row], true)}>Print Sales Record</button>
                    </div>
                    {canCorrect && (
                      <details className="pt-1">
                        <summary className="cursor-pointer text-sm font-semibold text-pbk-gold">Correct sale details</summary>
                        <form key={row.sales_version} onSubmit={event => void correct(event, row)} className="mt-3 grid gap-3 sm:grid-cols-3">
                          <label className="grid gap-1.5 text-sm font-semibold">Sold by
                            <select className={field} name="soldBy">
                              <option value="">{row.sold_by_name ?? "Keep unknown salesperson"}</option>
                              {employees.filter(employee => employee.id !== row.sold_by_employee_id).map(employee =>
                                <option key={employee.id} value={employee.id}>{employee.display_name}</option>)}
                            </select>
                          </label>
                          <label className="grid gap-1.5 text-sm font-semibold">PodPlay receipt
                            <input className={field} name="receipt" maxLength={80} defaultValue={row.podplay_receipt ?? ""} />
                          </label>
                          <label className="grid gap-1.5 text-sm font-semibold">Actual sale date
                            <input className={field} name="saleDate" type="date" defaultValue={row.sale_date ?? ""} />
                          </label>
                          <button className={secondary + " justify-self-start"} type="submit" disabled={savingCorrection}>Save sale details</button>
                        </form>
                      </details>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="mt-3 text-sm text-[#b4c5db]">No PBKNW-issued sales match these filters.</p>
            )}
            {matches.length > pageSize && (
              <div className="mt-3 flex items-center gap-2">
                <button className={secondary} type="button" disabled={page === 0} onClick={() => setInventoryPage(page - 1)}>Previous</button>
                <span className="text-sm">{page + 1} of {Math.ceil(matches.length / pageSize)}</span>
                <button className={secondary} type="button" disabled={(page + 1) * pageSize >= matches.length} onClick={() => setInventoryPage(page + 1)}>Next</button>
              </div>
            )}
          </div>
        </section>

        <HistoricalGiftInventory records={historicalRecords} className={panel} lookupTerm={filters.query} balance={filters.balance}
          hiddenByFilters={Boolean(filters.employee || filters.receipt === "recorded" || filters.from || filters.to)} />
      </div>
    </AppLayout>
  );
}
