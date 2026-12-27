"use client";

import { useRef, useState, type FormEvent } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { certificateNumber, certificateValue, giftLookupCertificateValue, giftRedeemedValue, giftRecordedCertificateValue, summarizeRecordedCertificateValue, giftCertificateSaleDate, giftMessageMaxLength, isGiftTrainingReceipt, type GiftCertificate, type GiftCertificateSummary, type GiftSalesEmployee, type GiftLookupRecord } from "@/lib/data/gift-certificates";
import { issueGiftCertificate, saveGiftSaleCorrection, searchGiftCertificates, managementGiftRecords, correctHistoricalGiftDetails, giftManagementAudit, giftRegisterAudit } from "./actions";
import { GiftCertificate as PrintableCertificate } from "./GiftCertificate";
import { GiftVerificationEditor, GiftVerificationSummary } from "./GiftVerificationEditor";
import { GiftRedemptionDetails, GiftRedemptionHistoryEditor } from "./GiftRedemptionHistory";
import { GiftAccountantReports } from "./GiftAccountantReports";
import { filterGiftSales, giftSalesReport, type GiftSalesFilters } from "@/lib/data/gift-sales-report";
import styles from "./gift-certificate.module.css";

const panel = "rounded-2xl border border-[#33465d] bg-[#152237] p-5 sm:p-6";
const field = "min-w-0 rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";
const button = "rounded-lg bg-pbk-gold px-4 py-2.5 font-bold text-[#111e32] hover:brightness-110 disabled:opacity-60";
const secondary = "rounded-lg border border-[#50637c] px-4 py-2.5 font-semibold text-white hover:bg-[#25354c] disabled:opacity-60";

export function GiftCertificateWorkspace({ summary, employees, defaultSeller, canCorrect }: {
  summary: GiftCertificateSummary | null;
  employees: GiftSalesEmployee[];
  defaultSeller: string;
  canCorrect: boolean;
}) {
  const [training, setTraining] = useState(false);
  const [accountantOpen,setAccountantOpen]=useState(false);
  const [records, setRecords] = useState<GiftLookupRecord[]>([]);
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
  const [view, setView] = useState<"search"|"sales"|"reconciliation"|"inventory"|"review"|"redemptions"|"">("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [audit, setAudit] = useState<{ id:string; text:string } | null>(null);
  async function showAudit(row: GiftLookupRecord) {
    const register=row.historical_register?await giftRegisterAudit(row.historical_register.reference):null;
    const result=row.kind!=="archive"?await giftManagementAudit(row.kind,row.certificate_number):null;
    if (register && "error" in register) setLookupError(register.error);
    else if (result && "error" in result) setLookupError(result.error);
    else setAudit({id:row.id,text:JSON.stringify({register:register?.records??[],...result},null,2)});
  }
  async function correctHistorical(event: FormEvent<HTMLFormElement>, row: GiftLookupRecord) {
    event.preventDefault(); setSavingCorrection(true);
    try {
      const result=await correctHistoricalGiftDetails(row.certificate_number,row.verification_version,new FormData(event.currentTarget));
      if("error" in result)setLookupError(result.error);
      else {setVerified(row.certificate_number);void loadView(view||"search");}
    } finally {setSavingCorrection(false);}
  }
  const matches = view === "sales" ? filterGiftSales(records, filters) : records;
  const reportTotal=summarizeRecordedCertificateValue(matches);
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

  async function loadView(next: "search"|"sales"|"reconciliation"|"inventory"|"review"|"redemptions", term = query) {
    setAccountantOpen(false); setLoading(true); setLookupError(""); setAudit(null); setView(next); setInventoryPage(0); setRecords([]);
    try {
      const result = next === "search" ? await searchGiftCertificates(term) : await managementGiftRecords(next);
      if ("error" in result) setLookupError(result.error);
      else setRecords(result.records);
    } catch { setLookupError("Unable to load records. Try again."); }
    finally { setLoading(false); }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void loadView("search", query);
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
        void loadView(view || "search");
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
        {summary && <section className={panel} aria-label="Management summary">
          <h2 className="text-lg font-bold">Management summary</h2>
          <dl className="mt-3 grid gap-3 grid-cols-2 md:grid-cols-4 text-sm">
            <div><dt>Active certificates</dt><dd className="text-xl font-bold">{summary.active_count}</dd></div>
            <div><dt>Outstanding certificate value</dt><dd className="text-xl font-bold">{certificateValue(summary.outstanding_gift_cents)}</dd></div>
            <div><dt><button className="text-left underline" onClick={()=>void loadView("reconciliation")}>Pending verification</button></dt><dd className="text-xl font-bold">{summary.pending_count} · {certificateValue(summary.pending_value)}</dd></div>
            <div><dt><button className="text-left underline" type="button" onClick={()=>void loadView("redemptions")}>Redeemed certificates</button></dt><dd className="text-xl font-bold">{summary.redeemed_count}</dd></div>
            <div><dt>Total redeemed value</dt><dd className="text-xl font-bold">{certificateValue(summary.redeemed_value)}{(summary.redeemed_unknown_count??0)>0&&<span className="block text-xs font-normal">Excludes {summary.redeemed_unknown_count} unknown values</span>}</dd></div>
            <div><dt>Voided certificates</dt><dd className="text-xl font-bold">{summary.void_count}</dd></div>
            <div><dt><button type="button" className="text-left underline" onClick={()=>void loadView("sales")}>Total certificate value</button></dt><dd className="text-xl font-bold">{certificateValue(summary.sales_value)}</dd><p className="text-xs text-[#b4c5db]">{summary.sales_count} non-void certificates{summary.sales_unknown_count>0&&<> · {summary.sales_unknown_count} with unknown value</>}</p></div>
            <div><dt><button className="underline" onClick={()=>void loadView("review")}>Management review</button></dt><dd className="text-xl font-bold">{summary.review_count}</dd></div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={secondary} onClick={()=>void loadView("sales")}>Certificate Reports</button>
            {canCorrect&&<button className={secondary} type="button" onClick={()=>{setView("");setRecords([]);setAccountantOpen(open=>!open);}}>Accountant Reports</button>}
            <button className={secondary} onClick={()=>void loadView("reconciliation")}>Reconciliation</button>
            <button className={secondary} onClick={()=>void loadView("inventory")}>Historical Inventory</button>
            <button className={secondary} onClick={()=>void loadView("redemptions")}>Redemption History</button>
          </div>
        </section>}
        {canCorrect&&accountantOpen&&<GiftAccountantReports onClose={()=>setAccountantOpen(false)}/>}
        <div className={panel}>
          <h2 className="text-lg font-bold">Sell Gift Certificate</h2>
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
              <label className="grid gap-1.5 text-sm font-semibold">Organization name (optional)
                <input className={field} name="organization" maxLength={80} autoComplete="off" />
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
            {!isGiftTrainingReceipt(certificate.podplay_receipt) && certificate.verification_status!=="open" && <p role="alert" className="mb-3 text-yellow-200">This certificate is not active. Reprinting does not restore validity.</p>}
            {printError && <p role="alert" className="mb-3 text-sm text-red-200">{printError}</p>}
            <PrintableCertificate certificate={certificate} showPurchaser={showPurchaser} />
          </section>
        )}

        <section className={panel} aria-labelledby="gift-certificate-lookup">
          <h2 id="gift-certificate-lookup" className="text-lg font-bold">Search Gift Certificate</h2>
          <form onSubmit={search} className="mt-4 flex flex-wrap gap-2">
            <input className={field + " flex-1"} aria-label="Certificate number, purchaser, recipient, organization or PodPlay receipt" placeholder="Certificate #, name, organization or receipt/reference" name="query" type="search" maxLength={80} required value={query} onChange={e=>setQuery(e.target.value)} />
            <button className={button} disabled={loading}>Search</button>
          </form>
          {lookupError && <p role="alert" className="mt-3 text-red-200">{lookupError}</p>}
          {verified !== null && <p role="status" className="mt-3 text-green-200">Certificate #{verified} updated.</p>}
          {loading && <p role="status">Loading certificates…</p>}
          {view && !loading && <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{view === "search" ? "Search results" : view === "sales" ? "Certificate reports" : view === "inventory" ? "Full inventory" : view === "review" ? "Management review" : view === "redemptions" ? "Redemption History" : "Pending verification"} · {matches.length}</h3>
              {view==="redemptions"&&<p className="font-semibold">Recorded redeemed value: {certificateValue(matches.reduce((total,row)=>total+(giftRedeemedValue(row)??0),0))}{matches.some(row=>row.verification_status!=="redeemed")&&<span className="block text-xs text-yellow-200">{matches.filter(row=>row.verification_status!=="redeemed").length} register conflicts require management confirmation.</span>}</p>}
              {view==="sales" && canCorrect && <button type="button" className={secondary} disabled={!matches.length || printing} onClick={()=>void printSales(matches)}>Print Certificate Report</button>}
              <button className={secondary} onClick={()=>{setView("");setRecords([])}}>Close results</button>
            </div>
            {view==="sales" && canCorrect && <div className="my-3 space-y-3">
              <p className="font-semibold">{reportTotal.count} non-void certificates · {certificateValue(reportTotal.value)} recorded value</p>
              <p className="text-xs text-[#b4c5db]">Includes historical and newly issued certificates; excludes voided values. Historical totals may include promotions or donations, not verified cash receipts. Date filters exclude records without a sale date.</p>
              <div className="grid gap-2 sm:grid-cols-2">
              <label>Search<input type="search" className={field+" w-full"} value={filters.query} onChange={e=>setFilters(f=>({...f,query:e.target.value}))} placeholder="Certificate, name or receipt"/></label>
              <label>From<input type="date" className={field} value={filters.from} onChange={e=>setFilters(f=>({...f,from:e.target.value}))}/></label>
              <label>Through<input type="date" className={field} value={filters.to} onChange={e=>setFilters(f=>({...f,to:e.target.value}))}/></label>
              <label>Employee<select className={field} value={filters.employee} onChange={e=>setFilters(f=>({...f,employee:e.target.value}))}><option value="">All</option>{employees.map(e=><option key={e.id}>{e.display_name}</option>)}</select></label>
            </div></div>}
            <ul className="divide-y divide-[#33465d]">
              {matches.slice(page*pageSize,(page+1)*pageSize).map(row=><li key={row.id} className="space-y-3 py-4">
                <p className="font-bold">#{certificateNumber(row.certificate_number)} · {view==="sales" ? "Recorded value "+(giftRecordedCertificateValue(row)===null?"Not recorded":certificateValue(giftRecordedCertificateValue(row)!)) : "Certificate value "+giftLookupCertificateValue(row)}</p>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  {Object.entries({"Purchaser":row.purchaser,"Recipient":row.recipient,"Organization":row.organization,"Sold by":row.sold_by_name,"Entered by":row.entered_by_name,"PodPlay receipt":row.podplay_receipt,"Sale date":giftCertificateSaleDate(row),"Notes":row.notes??row.gift_message}).map(([name,value])=><div key={name}><dt className="text-[#b4c5db]">{name}</dt><dd>{value??"Not recorded"}</dd></div>)}
                </dl>
                <GiftVerificationSummary record={row}/>
                <GiftRedemptionDetails record={row}/>
                {canCorrect && <GiftRedemptionHistoryEditor key={row.id+row.verification_version+(row.historical_redemption_version??0)}
                  record={row} onSaved={()=>{setVerified(row.certificate_number);void loadView(view||"search")}}/>}
                {row.kind!=="archive"&&<GiftVerificationEditor key={row.id+row.verification_version+row.redemption_state} record={row} canCorrect={canCorrect} onSaved={()=>void loadView(view || "search")}/>}
                <div className="flex flex-wrap gap-2">
                  {(row.kind==="issued" || (row.verification_status==="open" && !row.needs_review && !row.redemption_state)) && <button className={secondary} onClick={()=>openPreview(row)}>Preview / Reprint</button>}
                  <button className={secondary} disabled={printing} onClick={()=>void printSales([row],true)}>{row.kind==="archive"?"Print Certificate Record":"Print Sales Record"}</button>
                </div>
                {canCorrect && <><button className={secondary} onClick={()=>void showAudit(row)}>Review audit / redemption history</button>
                  {audit?.id===row.id&&<pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded bg-[#0f1726] p-3 text-xs">{audit.text}</pre>}</>}
                {canCorrect && row.kind==="historical" && <details><summary className="cursor-pointer font-semibold text-pbk-gold">Correct historical sales details</summary>
                  <form onSubmit={e=>void correctHistorical(e,row)} className="mt-3 grid gap-3 sm:grid-cols-2">
                    {([["purchaser","Purchaser",row.purchaser],["recipient","Recipient",row.recipient],["organization","Organization",row.organization],["seller","Sold by",row.sold_by_name],["entrant","Entered by (original, if known)",row.entered_by_name],["receipt","PodPlay receipt",row.podplay_receipt]] as const).map(([name,label,value])=><label key={name}>{label}<input className={field} name={name} maxLength={80} defaultValue={value??""}/></label>)}
                    <label>Sale date<input className={field} name="saleDate" type="date" defaultValue={row.sale_date??""}/></label>
                    <label>Evidence for correction<textarea name="evidence" className={field} required maxLength={2000}/></label>
                    <button disabled={savingCorrection} className={secondary}>Save historical details</button>
                  </form></details>}
                {canCorrect && row.kind==="issued" && <details><summary className="cursor-pointer font-semibold text-pbk-gold">Correct sale details</summary>
                  <form key={row.sales_version} onSubmit={e=>void correct(e,row)} className="mt-3 grid gap-3 sm:grid-cols-3">
                    <label>Sold by<select name="soldBy" className={field}><option value="">{row.sold_by_name??"Keep unknown salesperson"}</option>{employees.map(e=><option key={e.id} value={e.id}>{e.display_name}</option>)}</select></label>
                    <label>PodPlay receipt<input className={field} name="receipt" maxLength={80} defaultValue={row.podplay_receipt??""}/></label>
                    <label>Sale date<input className={field} name="saleDate" type="date" defaultValue={row.sale_date??""}/></label>
                    <button disabled={savingCorrection} className={secondary}>Save sale details</button>
                  </form></details>}
              </li>)}
            </ul>
            {!matches.length && <p role="status" className="mt-3">No matching certificates.</p>}
            {matches.length>pageSize && <div className="flex items-center gap-3"><button className={secondary} disabled={page===0} onClick={()=>setInventoryPage(page-1)}>Previous</button><span>{page+1} of {Math.ceil(matches.length/pageSize)}</span><button className={secondary} disabled={(page+1)*pageSize>=matches.length} onClick={()=>setInventoryPage(page+1)}>Next</button></div>}
          </div>}
        </section>
      </div>
    </AppLayout>
  );
}
