"use client";
import { useRef, useState, type FormEvent } from "react";
import { certificateValue, type GiftLookupRecord } from "@/lib/data/gift-certificates";
import { giftBalanceLabels } from "@/lib/data/gift-sales-report";
import { giftOperation } from "./actions";

const field = "w-full rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2 text-white";
const button = "rounded-lg border border-[#50637c] px-3 py-2 font-semibold disabled:opacity-50";

export function GiftVerificationSummary({ record }: { record: GiftLookupRecord }) {
  return <div className="space-y-1">
    <p className="font-semibold">{giftBalanceLabels[record.verification_status]}</p>
    {record.needs_review && <p role="alert" className="text-yellow-200">{record.historical_register?"Historical register conflict — management review required; redemption blocked.":"Legacy value discrepancy — management review required; redemption blocked."}</p>}
    {record.redemption_state === "reserved" && <p className="text-yellow-200">Redemption in progress — do not apply another PodPlay credit.</p>}
  </div>;
}

export function GiftVerificationEditor({ record, canCorrect, onSaved }: {
  record: GiftLookupRecord; canCorrect: boolean; onSaved: () => void;
}) {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState("");
  const [account, setAccount] = useState("");
  const [finished, setFinished] = useState(false);
  const [mode, setMode] = useState<"verify" | "verify_redeemed" | "void" | "release" | "recover_complete">("verify");
  async function submit(event: FormEvent<HTMLFormElement>, operation: Parameters<typeof giftOperation>[3]) {
    event.preventDefault();
    if (record.kind==="archive" || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      const response = await giftOperation(record.kind, record.certificate_number, record.verification_version, operation, new FormData(event.currentTarget), token);
      if ("error" in response) setError(response.error);
      else if (response.status === "reserved" && response.token) setToken(response.token);
      else { setFinished(true); setToken(null); onSaved(); }
    } catch { setError("Request interrupted. Do not apply credit again. Search again or contact management."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const pending = record.verification_status === "pending";
  const active = record.verification_status === "open" && !record.needs_review;
  const locked = record.redemption_state === "reserved";
  if (finished) return <p role="status" className="text-green-200">Saved. Refreshing certificate details.</p>;
  return <div className="space-y-3 text-sm">
    {active && !locked && !token && <details>
      <summary className="cursor-pointer font-semibold text-pbk-gold">Redeem full certificate</summary>
      <form className="mt-3 space-y-3" onSubmit={e => void submit(e,"reserve")}>
        <p>Certificate value: <strong>{certificateValue(record.amount_cents)}</strong>. Reserve before applying club credit in PodPlay.</p>
        <label className="block">Receiving PodPlay account<input name="account" className={field} required maxLength={200} value={account} onChange={e=>setAccount(e.target.value)}/></label>
        {record.recipient && <label className="flex gap-2"><input name="identity" type="checkbox" required/> I verified identification for {record.recipient}.</label>}
        <label className="flex gap-2"><input name="confirm" type="checkbox" required/> I confirmed the correct PodPlay account.</label>
        <button disabled={busy} className={button}>Reserve certificate</button>
      </form>
    </details>}
    {token && <form onSubmit={e=>void submit(e,"complete")} className="space-y-3 rounded-lg border border-yellow-500 p-3">
      <p className="font-bold">Reserved. Apply exactly {certificateValue(record.amount_cents)} to {account} in PodPlay once.</p>
      <p>Do not repeat the transfer if the confirmation fails. Contact management if unsure.</p>
      <label className="block">PodPlay transaction reference (optional)<input name="reference" className={field} maxLength={200}/></label>
      <label className="block">Notes (optional)<textarea name="notes" className={field} maxLength={2000}/></label>
      <label className="flex gap-2"><input name="confirm" type="checkbox" required/> I successfully applied the entire certificate value in PodPlay.</label>
      <button disabled={busy} className={button}>Confirm redemption</button>
    </form>}
    {canCorrect && !token && !record.needs_review && (pending || active || locked) && <details>
      <summary className="cursor-pointer font-semibold text-pbk-gold">{locked ? "Resolve interrupted redemption" : "Management verification / void"}</summary>
      <form className="mt-3 space-y-3" onSubmit={e=>void submit(e,locked && mode!=="recover_complete" ? "release" : !locked && !pending ? "void" : mode)}>
        {locked ? <select className={field} value={mode==="recover_complete" ? mode : "release"} onChange={e=>setMode(e.target.value as typeof mode)}>
          <option value="release">Release reservation — confirmed no credit applied</option><option value="recover_complete">Confirm full credit already applied</option></select> : pending ? <select className={field} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
          <option value="verify">Verify as active</option><option value="verify_redeemed">Verify historically redeemed</option><option value="void">Void</option></select> : <p>Void this active certificate.</p>}
        <label className="block">Evidence / reason (required)<textarea className={field} name="notes" required maxLength={2000}/></label>
        {locked && mode==="recover_complete" && <label className="block">PodPlay reference<input name="reference" className={field} maxLength={200}/></label>}
        <label className="flex gap-2"><input name="confirm" type="checkbox" required/> I verified the underlying records in PodPlay and confirm this action. For active verification, the full value remains available and no certificate credit has been transferred.</label>
        <button className={button} disabled={busy}>Save management decision</button>
      </form>
    </details>}
    {error && <p role="alert" className="text-red-200">{error}</p>}
  </div>;
}
