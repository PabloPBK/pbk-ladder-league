"use client";

import { useRef, useState, type FormEvent } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { certificateDate, certificateNumber, certificateValue, giftMessageMaxLength, type GiftCertificate, type GiftCertificateSummary, type HistoricalGiftCertificate } from "@/lib/data/gift-certificates";
import { findGiftCertificates, issueGiftCertificate } from "./actions";
import { GiftCertificate as PrintableCertificate } from "./GiftCertificate";
import { GiftVerificationEditor, GiftVerificationSummary } from "./GiftVerificationEditor";
import { HistoricalGiftInventory } from "./HistoricalGiftInventory";
import styles from "./gift-certificate.module.css";

const panel = "rounded-2xl border border-[#33465d] bg-[#152237] p-5 sm:p-6";
const field = "min-w-0 rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";
const button = "rounded-lg bg-pbk-gold px-4 py-2.5 font-bold text-[#111e32] hover:brightness-110 disabled:opacity-60";
const secondary = "rounded-lg border border-[#50637c] px-4 py-2.5 font-semibold text-white hover:bg-[#25354c] disabled:opacity-60";

export function GiftCertificateWorkspace({ initialRecords, historicalRecords, summary }: {
  initialRecords: GiftCertificate[];
  historicalRecords: HistoricalGiftCertificate[];
  summary: GiftCertificateSummary;
}) {
  const [training, setTraining] = useState(false);
  const [records, setRecords] = useState(initialRecords);
  const [certificate, setCertificate] = useState<GiftCertificate | null>(null);
  const [showPurchaser, setShowPurchaser] = useState(false);
  const [printError, setPrintError] = useState("");
  const [printing, setPrinting] = useState(false);
  const [issueError, setIssueError] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [searching, setSearching] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [verified, setVerified] = useState<number | null>(null);
  const [searched, setSearched] = useState(false);
  const [lookupTerm, setLookupTerm] = useState("");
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

  async function printCertificate() {
    if (!certificate || printing) return;
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setPrintError("Allow pop-ups for this site, then try opening the print PDF again.");
      return;
    }
    tab.opener = null;
    setPrintError("");
    setPrinting(true);
    try {
      const logo = new window.Image();
      logo.src = "/pbk-logo.png";
      const [{ buildGiftCertificatePdf }] = await Promise.all([
        import("@/lib/data/gift-certificate-pdf"),
        logo.decode(),
      ]);
      const pdf = await buildGiftCertificatePdf(certificate, showPurchaser, logo);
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
      setPrintError("The certificate PDF could not be opened. Try again.");
    } finally {
      setPrinting(false);
    }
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
        if (result.certificate.podplay_receipt !== "TRAINING-0000") setRecords(current => [result.certificate, ...current.filter(row => row.id !== result.certificate.id)].slice(0, 25));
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

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("query") ?? "");
    setSearching(true);
    setLookupError("");
    try {
      const result = await findGiftCertificates(term.trim().replace(/^#/, ""));
      if ("error" in result) setLookupError(result.error);
      else {
        setRecords(result.records);
        setLookupTerm(term);
        setSearched(Boolean(term.trim()));
      }
    } catch {
      setLookupError("Search was interrupted. Try again.");
    } finally {
      setSearching(false);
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
                <input className={field} name="receipt" onChange={event => setTraining(event.target.value.trim().toUpperCase() === "TRAINING-0000")} required maxLength={80} autoComplete="off" />
              </label>
              <label className="grid gap-1.5 text-sm font-semibold">Gift value in USD
                <input className={field} name="amount" required inputMode="decimal" placeholder="50.00" maxLength={10}
                  pattern="[0-9]{1,7}(\.[0-9]{1,2})?" />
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
                <p className="mt-1 text-sm text-[#b4c5db]">{certificate.podplay_receipt === "TRAINING-0000" ? "Training only — not valid for redemption." : "Match the value to the receipt, then stamp and initial the printed certificate."}</p>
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
          <form onSubmit={search} className="mt-4 flex flex-wrap items-end gap-2">
            <label className="grid min-w-[14rem] flex-1 gap-1.5 text-sm font-semibold">
              Certificate number, PodPlay receipt, or purchaser name
              <input className={field} name="query" maxLength={80} autoComplete="off" />
            </label>
            <button type="submit" className={secondary} disabled={searching}>{searching ? "Searching…" : "Search"}</button>
          </form>
          {verified !== null && <p role="status" className="mt-3 text-sm text-green-200">Certificate #{verified} updated.</p>}
          {lookupError && <p role="alert" className="mt-3 text-sm text-red-200">{lookupError}</p>}
          <div className="mt-5">
            <h3 className="text-sm font-bold text-[#b4c5db]">{searched ? "Newly issued certificate results" : "Recent certificates"}</h3>
            {records.length ? (
              <ul className="mt-2 divide-y divide-[#33465d]">
                {records.map(row => (
                  <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{certificateNumber(row.certificate_number)} · {certificateValue(row.amount_cents)}</p>
                      <p className="break-all text-sm text-[#b4c5db]">{row.podplay_receipt} · {certificateDate(row.issued_at)}{row.purchaser && " · " + row.purchaser}</p>
                      <div className="mt-1 text-sm"><GiftVerificationSummary record={row} /></div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <GiftVerificationEditor kind="issued" record={row} onSaved={verification => {
                        setRecords(current => current.map(item => item.id === row.id ? { ...item, ...verification } : item));
                        setVerified(row.certificate_number);
                      }} />
                      <button type="button" className={secondary} onClick={() => openPreview(row)}
                        aria-label={`Preview ${certificateNumber(row.certificate_number)} for reprint`}>Preview / Reprint</button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="mt-3 text-sm text-[#b4c5db]">{searched ? "No newly issued certificates matched. See historical inventory below." : "No certificates have been created yet."}</p>
            )}
          </div>
        </section>

        <HistoricalGiftInventory records={historicalRecords} className={panel} lookupTerm={lookupTerm} />
      </div>
    </AppLayout>
  );
}
