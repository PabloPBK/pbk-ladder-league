"use client";

import { useRef, useState, type FormEvent } from "react";
import { certificateValue, type GiftVerification, type GiftVerificationStatus } from "@/lib/data/gift-certificates";
import { saveGiftVerification } from "./actions";

const labels: Record<GiftVerificationStatus, string> = {
  pending: "Pending verification",
  open: "Outstanding",
  redeemed: "Redeemed",
  void: "Void",
};

const field = "w-full rounded-lg border border-[#50637c] bg-[#0f1726] px-3 py-2.5 text-white";

export function GiftVerificationSummary({ record }: { record: GiftVerification }) {
  return (
    <div className="space-y-1">
      <p className={record.verification_status === "pending" ? "text-pbk-gold" : undefined}>
        {labels[record.verification_status]}
      </p>
      {record.remaining_gift_cents !== null && (
        <p className="text-xs text-[#b4c5db]">
          {certificateValue(record.remaining_gift_cents)} remaining
          {!!record.remaining_club_credit_cents && ` · ${certificateValue(record.remaining_club_credit_cents)} club credit`}
        </p>
      )}
    </div>
  );
}

export function GiftVerificationEditor({ kind, record, onSaved }: {
  kind: "historical" | "issued";
  record: GiftVerification & { certificate_number: number };
  onSaved: (verification: GiftVerification) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState("");
  const [gift, setGift] = useState("");
  const [credit, setCredit] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const titleId = `reconcile-${kind}-${record.certificate_number}`;

  function showEditor() {
    setStatus(record.verification_status === "pending" ? "" : record.verification_status);
    setGift(record.remaining_gift_cents == null ? "" : (record.remaining_gift_cents / 100).toFixed(2));
    setCredit(record.remaining_club_credit_cents == null ? "" : (record.remaining_club_credit_cents / 100).toFixed(2));
    setError("");
    dialog.current?.showModal();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await saveGiftVerification(kind, record.certificate_number, record.verification_version, form);
      if ("error" in result) setError(result.error);
      else {
        onSaved(result.verification);
        dialog.current?.close();
      }
    } catch {
      setError("The save was interrupted. Reload the inventory to check the record.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" onClick={showEditor}
        className="rounded-lg border border-[#50637c] px-3 py-2 text-sm font-semibold text-white hover:bg-[#25354c]"
        aria-label={`Reconcile certificate #${record.certificate_number}`}>Reconcile</button>
      <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { if (busy) event.preventDefault(); }}
        className="m-auto w-[min(28rem,90vw)] rounded-2xl border border-[#50637c] bg-[#152237] p-5 text-white backdrop:bg-black/75">
        <h3 id={titleId} className="text-xl font-bold">Reconcile certificate #{record.certificate_number}</h3>
        <p className="mt-2 text-sm text-[#b4c5db]">Record the status and balance you verified in PodPlay.</p>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <fieldset disabled={busy} className="space-y-3">
            <label className="grid gap-1 text-sm font-semibold">Status
              <select className={field} name="status" value={status} onChange={event => setStatus(event.target.value)} required>
                <option value="">Choose status</option>
                <option value="open">Outstanding</option>
                <option value="redeemed">Redeemed</option>
                <option value="void">Void</option>
              </select>
            </label>
            {status === "open" && (
              <>
                <label className="grid gap-1 text-sm font-semibold">Remaining gift balance (USD)
                  <input className={field} name="giftBalance" inputMode="decimal" placeholder="0.00"
                    maxLength={10} required value={gift} onChange={event => setGift(event.target.value)} />
                </label>
                {kind === "historical" && (
                  <label className="grid gap-1 text-sm font-semibold">Remaining club credit (USD, optional)
                    <input className={field} name="creditBalance" inputMode="decimal" placeholder="0.00"
                      maxLength={10} value={credit} onChange={event => setCredit(event.target.value)} />
                  </label>
                )}
              </>
            )}
            {(status === "redeemed" || status === "void") && (
              <p className="text-sm text-[#b4c5db]">Remaining balance will be saved as $0.00.</p>
            )}
          </fieldset>
          {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}
              className="rounded-lg border border-[#50637c] px-3 py-2 font-semibold disabled:opacity-60">Cancel</button>
            <button type="submit" disabled={busy}
              className="rounded-lg bg-pbk-gold px-3 py-2 font-bold text-[#111e32] disabled:opacity-60">
              {busy ? "Saving…" : "Save verification"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
