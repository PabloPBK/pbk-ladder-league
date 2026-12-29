"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  blankFinancialReport, calculateFinancialReport, centsFromInput, countFields, facilityLabels, maxCount,
  maxExpenses, moneyFields, moneyInput, moneySections, parseFinancialReport, usd,
  type CountKey, type FinancialFacility, type FinancialReport, type MoneyKey, type SavedFinancialReport,
} from "@/lib/data/tournament-financial-report";

const endpoint = "/api/league-revenue/tournaments";
const fieldClass = "min-h-11 w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-60";
const buttonClass = "rounded-lg border border-zinc-600 px-4 py-2.5 text-sm font-bold hover:bg-zinc-800 disabled:opacity-50";
const primaryClass = "rounded-lg bg-pbk-gold px-4 py-2.5 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:opacity-50";

type ExpenseInput = { label: string; amount: string; owedToZZ2: string };
type FormState = Omit<FinancialReport, "counts" | "money" | "expenses"> & {
  counts: Record<CountKey, string>; money: Record<MoneyKey, string>; expenses: ExpenseInput[];
};
function toForm(report: FinancialReport): FormState {
  return { ...report, counts: Object.fromEntries(countFields.map(([key]) => [key, report.counts[key] ? String(report.counts[key]) : ""])) as FormState["counts"],
    money: Object.fromEntries(moneyFields.map(([key]) => [key, moneyInput(report.money[key])])) as FormState["money"],
    expenses: report.expenses.map(expense => ({ label: expense.label, amount: moneyInput(expense.amount), owedToZZ2: moneyInput(expense.owedToZZ2) })),
  };
}
function fromForm(form: FormState, preview: boolean): FinancialReport {
  function count(value: string) {
    const parsed = /^\d*$/.test(value) ? Number(value) : NaN;
    return preview && (!Number.isFinite(parsed) || parsed > maxCount) ? 0 : parsed;
  }
  function cents(value: string) {
    const parsed = centsFromInput(value);
    return preview && !Number.isFinite(parsed) ? 0 : parsed;
  }
  return { ...form,
    counts: Object.fromEntries(countFields.map(([key]) => [key, count(form.counts[key])])) as FinancialReport["counts"],
    money: Object.fromEntries(moneyFields.map(([key]) => [key, cents(form.money[key])])) as FinancialReport["money"],
    expenses: form.expenses.map(expense => ({ label: expense.label, amount: cents(expense.amount), owedToZZ2: cents(expense.owedToZZ2) })),
  };
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border border-zinc-700 bg-zinc-900 p-4 sm:p-5">
    <h2 className="mb-4 text-lg font-bold text-white">{title}</h2>{children}
  </section>;
}
function MoneyField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium text-zinc-200">
    {label}
    <span className="relative">
      <span aria-hidden="true" className="absolute left-3 top-2.5 text-zinc-400">$</span>
      <input type="text" inputMode="decimal" placeholder="0.00" className={fieldClass + " pl-7 tabular-nums"}
        value={value} onChange={event => onChange(event.target.value)} maxLength={11} />
    </span>
  </label>;
}
function AmountRow({ label, amount, strong = false }: { label: string; amount: number; strong?: boolean }) {
  return <div className={`flex items-start justify-between gap-3 py-2 text-sm ${strong ? "border-t border-zinc-700 font-bold text-white" : "text-zinc-300"}`}>
    <span>{label}</span><span className="shrink-0 text-right tabular-nums">{usd(amount)}</span>
  </div>;
}

export default function TournamentFinancialReports({ facilities, canEdit }: { facilities: FinancialFacility[]; canEdit: boolean }) {
  const [saved, setSaved] = useState<SavedFinancialReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<FormState | null>(null);
  const [current, setCurrent] = useState<SavedFinancialReport | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [facilityFilter, setFacilityFilter] = useState("");
  const [yearFilter, setYearFilter] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: abort.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load tournament reports.");
      setSaved(data.reports);
    }).catch(failure => { if (!abort.signal.aborted) setLoadError(failure.message); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  function open(report: SavedFinancialReport | null) {
    if (saving || (dirty && !window.confirm("Discard unsaved changes?"))) return;
    setCurrent(report); setForm(toForm(report?.report ?? blankFinancialReport(facilities[0])));
    setDirty(false); setError(""); setNotice("");
  }
  function close() {
    if (saving || (dirty && !window.confirm("Discard unsaved changes?"))) return;
    setForm(null); setCurrent(null); setDirty(false); setError(""); setNotice("");
  }
  function change(update: (form: FormState) => FormState) {
    if (!canEdit || saving) return;
    setForm(previous => previous ? update(previous) : previous); setDirty(true); setNotice(""); setError("");
  }
  async function save(status: "draft" | "final") {
    if (!form || saving || !canEdit) return;
    setError(""); setNotice("");
    let report;
    try { report = parseFinancialReport({ ...fromForm(form, false), status }); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Invalid report."); return; }
    setSaving(true);
    try {
      const response = await fetch(current ? endpoint + "/" + current.id : endpoint, {
        method: current ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(current ? { revision: current.revision, report } : report),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save report.");
      const record = data.saved as SavedFinancialReport;
      setSaved(previous => [record, ...previous.filter(item => item.id !== record.id)]);
      setForm(toForm(record.report)); setCurrent(record); setDirty(false);
      setNotice(status === "final" ? "Final report saved. Your ownership PDF is ready." : "Draft saved.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Unable to save report."); }
    finally { setSaving(false); }
  }

  const years = [...new Set(saved.map(item => item.report.eventDate.slice(0, 4)))].sort().reverse();
  const filtered = saved.filter(({ report }) => (!facilityFilter || report.facility === facilityFilter) &&
    (!yearFilter || report.eventDate.startsWith(yearFilter)) && report.name.toLowerCase().includes(search.trim().toLowerCase()));
  const annual = filtered.filter(({ report }) => report.status === "final").reduce((sum, { report }) => {
    const totals = calculateFinancialReport(report);
    return { collections: sum.collections + totals.netCollections, profit: sum.profit + totals.finalIncome, owed: sum.owed + totals.owedToZZ2, count: sum.count + 1 };
  }, { collections: 0, profit: 0, owed: 0, count: 0 });

  if (!form) return <div className="mx-auto max-w-6xl space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Saved tournament reports</h2>
      {canEdit && <button type="button" className={primaryClass} onClick={() => open(null)} disabled={loading}>New tournament report</button>}
    </div>
    {loadError && <p role="alert" className="rounded-lg border border-red-700 bg-red-950 p-3 text-sm text-red-200">{loadError}</p>}
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm">Search tournament<input className={fieldClass} value={search} onChange={event => setSearch(event.target.value)} placeholder="Tournament name" /></label>
      <label className="grid gap-1 text-sm">Facility<select className={fieldClass} value={facilityFilter} onChange={event => setFacilityFilter(event.target.value)}><option value="">All facilities</option>{facilities.map(facility => <option key={facility} value={facility}>{facilityLabels[facility]}</option>)}</select></label>
      <label className="grid gap-1 text-sm">Year<select className={fieldClass} value={yearFilter} onChange={event => setYearFilter(event.target.value)}><option value="">All years</option>{years.map(year => <option key={year}>{year}</option>)}</select></label>
    </div>
    <div className="grid gap-3 sm:grid-cols-3">
      {([["Collections", annual.collections], ["Projected net income", annual.profit], ["Still owed to ZZ2", annual.owed]] as const).map(([label, amount]) =>
        <div className="rounded-xl border border-zinc-700 bg-zinc-900 p-4" key={label}><p className="text-sm text-zinc-400">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{usd(amount)}</p></div>
      )}
    </div>
    <p className="text-sm text-zinc-400">Totals include {annual.count} finalized {annual.count === 1 ? "report" : "reports"} matching these filters. Drafts are excluded.</p>
    {loading ? <p role="status">Loading saved reports…</p> : filtered.length === 0 ? <div className="rounded-xl border border-zinc-700 p-8 text-center text-zinc-400">{saved.length ? "No matching reports." : "No tournament reports saved yet."}</div> :
      <div className="overflow-x-auto rounded-xl border border-zinc-700">
        <table className="w-full min-w-[730px] text-left text-sm">
          <thead className="bg-zinc-900 text-zinc-300"><tr>{["Tournament", "Date", "Facility", "Status", "Net collections", "Projected income", "Actions"].map(label => <th key={label} className="p-3">{label}</th>)}</tr></thead>
          <tbody>{filtered.map(item => {
            const report = item.report, totals = calculateFinancialReport(report);
            return <tr key={item.id} className="border-t border-zinc-700"><td className="p-3 font-semibold">{report.name}</td><td className="p-3 whitespace-nowrap">{report.eventDate}</td><td className="p-3">{facilityLabels[report.facility]}</td><td className="p-3 capitalize">{report.status}</td><td className="p-3 tabular-nums">{usd(totals.netCollections)}</td><td className="p-3 tabular-nums">{usd(totals.finalIncome)}</td>
              <td className="p-3"><div className="flex gap-2"><button type="button" className={buttonClass} onClick={() => open(item)}>{canEdit ? "Open" : "View"}</button><a className={buttonClass} href={endpoint + "/" + item.id + "?format=pdf"}>PDF</a></div></td></tr>;
          })}</tbody>
        </table>
      </div>}
  </div>;

  const result = calculateFinancialReport(fromForm(form, true));
  const selectedStatus = current?.report.status;
  const saveButtons = <div className="flex flex-wrap gap-2">
    {canEdit && <><button type="button" onClick={() => save("draft")} disabled={saving} className={buttonClass}>{saving ? "Saving…" : "Save draft"}</button><button type="button" onClick={() => save("final")} disabled={saving} className={primaryClass}>{selectedStatus === "final" ? "Save final report" : "Finalize report"}</button></>}
    {current && !dirty && <a href={endpoint + "/" + current.id + "?format=pdf"} className={buttonClass}>Download PDF</a>}
  </div>;

  return <div className="mx-auto max-w-7xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><button type="button" onClick={close} className="mb-2 text-sm font-semibold text-pbk-blue-light hover:underline">← All tournament reports</button>
        <h2 className="text-2xl font-bold">{current ? current.report.name : "New tournament report"}</h2>
        <p className="text-sm text-zinc-400">{selectedStatus ? (selectedStatus === "final" ? "Final report" : "Saved draft") : "Not yet saved"}{dirty ? " · Unsaved changes" : ""}</p>
      </div>{saveButtons}
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-700 bg-red-950 p-3 text-red-200">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-emerald-700 bg-emerald-950 p-3 text-emerald-200">{notice}</p>}
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <fieldset disabled={!canEdit || saving} className="min-w-0 space-y-4 disabled:opacity-90">
        <Section title="Tournament details">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium sm:col-span-2">Tournament name<input className={fieldClass} maxLength={120} value={form.name} onChange={event => change(f => ({ ...f, name: event.target.value }))} /></label>
            <label className="grid gap-1 text-sm font-medium">Facility<select className={fieldClass} value={form.facility} onChange={event => change(f => ({ ...f, facility: event.target.value as FinancialFacility }))}>{facilities.map(facility => <option key={facility} value={facility}>{facilityLabels[facility]}</option>)}</select></label>
            <label className="grid gap-1 text-sm font-medium">Tournament date<input className={fieldClass} type="date" value={form.eventDate} onChange={event => change(f => ({ ...f, eventDate: event.target.value }))} /></label>
          </div>
        </Section>
        <Section title="Registration">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {countFields.map(([key, label]) => <label key={key} className="grid gap-1 text-sm font-medium">{label}<input className={fieldClass} inputMode="numeric" placeholder="0" maxLength={6} value={form.counts[key]} onChange={event => change(f => ({ ...f, counts: { ...f.counts, [key]: event.target.value } }))} /></label>)}
          </div>
          <p className="mt-3 text-sm text-zinc-400">Entered: {result.participation === null ? "N/A" : result.participation.toFixed(2) + "%"} of registrations. Goal achieved: {result.goalAchieved === null ? "N/A" : result.goalAchieved.toFixed(2) + "%"}.</p>
        </Section>
        {moneySections.map(section => <Section key={section.title} title={section.title}>
          {section.title === "Discounts" && <p className="mb-3 text-sm text-zinc-400">Reported separately; discounts are not deducted from actual collections a second time.</p>}
          {section.title === "Amounts owed" && <p className="mb-3 text-sm text-zinc-400">Enter unpaid liabilities only, excluding refunds already processed. Receivables are reported separately until collected.</p>}
          <div className="grid gap-3 sm:grid-cols-2">{section.fields.map(([key, label]) =>
            <MoneyField key={key} label={label} value={form.money[key]} onChange={value => change(f => ({ ...f, money: { ...f.money, [key]: value } }))} />
          )}</div>
          {section.title === "Platform fees" && <><label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={form.setupOwedToZZ2} onChange={event => change(f => ({ ...f, setupOwedToZZ2: event.target.checked }))} /> Setup fee is still owed to ZZ2</label><p className="mt-2 text-sm font-semibold">Platform balance: {usd(result.platformBalance)}</p></>}
          {section.title === "Per-player fee" && <p className="mt-3 text-sm font-semibold">Registered players × fee: {usd(result.perPlayerFee)}</p>}
        </Section>)}
        <Section title="Operating expenses">
          <p className="mb-4 text-sm text-zinc-400">Enter each direct expense and, if applicable, the portion still owed to ZZ2. The per-player fee is calculated separately.</p>
          <div className="space-y-3">
            {form.expenses.map((item, index) => <div key={index} className="grid gap-3 rounded-lg border border-zinc-700 p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
              <label className="grid gap-1 text-sm">Expense description<input className={fieldClass} value={item.label} maxLength={100} onChange={event => change(f => ({ ...f, expenses: f.expenses.map((expense, i) => i === index ? { ...expense, label: event.target.value } : expense) }))} /></label>
              {(["amount", "owedToZZ2"] as const).map(key => <MoneyField key={key} label={key === "amount" ? "Expense" : "Owed to ZZ2"} value={item[key]} onChange={value => change(f => ({ ...f, expenses: f.expenses.map((expense, i) => i === index ? { ...expense, [key]: value } : expense) }))} />)}
              <button className="rounded-lg border border-zinc-700 px-3 py-2.5 text-sm text-zinc-300 hover:text-red-300" type="button" aria-label={`Remove expense ${index + 1}`} onClick={() => change(f => ({ ...f, expenses: f.expenses.filter((_, i) => i !== index) }))}>Remove</button>
            </div>)}
          </div>
          <button className={buttonClass + " mt-3"} type="button" disabled={form.expenses.length >= maxExpenses} onClick={() => change(f => ({ ...f, expenses: [...f.expenses, { label: "", amount: "", owedToZZ2: "" }] }))}>+ Add expense</button>
        </Section>
        <Section title="Reporting notes"><label className="grid gap-1 text-sm">Optional accounting or reimbursement notes<textarea rows={4} className={fieldClass} maxLength={1500} value={form.notes} onChange={event => change(f => ({ ...f, notes: event.target.value }))} /></label></Section>
      </fieldset>
      <aside className="space-y-4 xl:sticky xl:top-4">
        <Section title="Live financial summary">
          <AmountRow label="Gross payments" amount={result.gross} />
          <AmountRow label="Refunds, reversals & fees" amount={result.netCollections - result.gross} />
          <AmountRow label="Net collections" amount={result.netCollections} strong />
          <AmountRow label="Platform fees" amount={-result.platform} />
          <AmountRow label="Expected income" amount={result.expectedIncome} strong />
          <AmountRow label="Direct operating expenses" amount={-result.directExpenses} />
          <AmountRow label="Net income before liabilities" amount={result.netBeforeLiabilities} strong />
          <AmountRow label="Still owed to players" amount={-fromForm(form, true).money.owedToPlayers} />
          <div className="mt-3 rounded-lg border border-zinc-600 bg-zinc-950 p-4">
            <p className="text-sm font-medium text-zinc-300">Projected final net income</p>
            <p className={`mt-1 text-3xl font-bold tabular-nums ${result.finalIncome < 0 ? "text-red-300" : "text-emerald-300"}`}>{usd(result.finalIncome)}</p>
          </div>
          <div className="mt-4">
            <AmountRow label="Total discounts (reported only)" amount={result.discounts} />
            <AmountRow label="Total expenses incl. platform" amount={result.totalExpenses} />
            <AmountRow label="Still owed to ZZ2 (already included)" amount={result.owedToZZ2} strong />
          </div>
        </Section>
        <p className="text-sm text-zinc-400">Save a draft or finalize the report to download a PDF. All saved totals use the same calculation as the live summary.</p>
        {saveButtons}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      </aside>
    </div>
  </div>;
}
