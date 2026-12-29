"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { noShowMoney, parseNoShowAmount } from "@/lib/data/open-play-no-show-billing";
import type { NoShowPlayerGroup, NoShowQueueEntry, NoShowStatus } from "@/lib/data/open-play-no-shows";

type Action = "claim" | "release" | "charged" | "exception" | "refund" | "note" | "correct_charge";

const sessionDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const sessionTime = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" });
const reviewedAt = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
});

const defaultChargeAmount = "15.00";
const actionButton = "rounded-lg border border-zinc-600 px-3 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50";
const textField = "mt-1 block w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-white";

export function NoShowQueue({ entries, groups, status, userId, canManage }: {
  entries: NoShowQueueEntry[];
  groups: NoShowPlayerGroup[];
  status: NoShowStatus;
  userId: string;
  canManage: boolean;
}) {
  const [staffName, setStaffName] = useState("");
  const outcome = status === "reversed" ? "reversal" : "charge";

  return <>
    <label className="mb-4 block max-w-xs text-sm font-semibold">
      Your staff name
      <input value={staffName} onChange={(event) => setStaffName(event.target.value)} className={textField}
        placeholder="First and last name" maxLength={100} autoComplete="name" />
    </label>
    {groups.length > 0 ? (
      <ul className="space-y-2">
        {groups.map(({ player_key, entries }) => {
          const [{ player_name, player_email }] = entries;
          return (
            <li key={`${status}:${player_key}`}>
              <details className="rounded-lg border border-zinc-700">
                <summary className="cursor-pointer rounded-lg px-4 py-3 text-zinc-300 hover:bg-zinc-800">
                  <span className="ml-1 inline-flex max-w-[90%] flex-wrap items-center gap-x-3 gap-y-1 align-middle">
                    <span className="break-all font-bold text-white">{player_name}</span>
                    <span className="rounded-full bg-blue-950 px-2 py-0.5 text-xs font-semibold text-blue-200">
                      {entries.length} {outcome}{entries.length === 1 ? "" : "s"}
                    </span>
                    {player_email && <span className="break-all text-sm text-zinc-400">{player_email}</span>}
                  </span>
                </summary>
                <ul className="divide-y divide-zinc-800 border-t border-zinc-800 px-4">
                  {entries.map((entry) => (
                    <QueueEntry key={entry.id} entry={entry} userId={userId} canManage={canManage} staffName={staffName} setStaffName={setStaffName} grouped />
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    ) : (
      <ul className="divide-y divide-zinc-800">
        {entries.map((entry) => <QueueEntry key={entry.id} entry={entry} userId={userId} canManage={canManage} staffName={staffName} setStaffName={setStaffName} />)}
      </ul>
    )}
  </>;
}

function QueueEntry({ entry, userId, staffName, setStaffName, canManage, grouped = false }: {
  entry: NoShowQueueEntry;
  userId: string;
  staffName: string;
  setStaffName: (name: string) => void;
  canManage: boolean;
  grouped?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [showNamePrompt, setShowNamePrompt] = useState(false);
  const reviewNameInput = useRef<HTMLInputElement>(null);
  const startReviewButton = useRef<HTMLButtonElement>(null);
  const [chargeAmount, setChargeAmount] = useState(defaultChargeAmount);
  const [refundAmount, setRefundAmount] = useState("");
  const [reason, setReason] = useState("");
  const [correction, setCorrection] = useState<{ amount: string; reason: string; version: number; status: string } | null>(null);
  const [noteDraft, setNoteDraft] = useState<{ text: string; version: string | null } | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const isPending = entry.status === "pending";
  const isMyReview = entry.claimed_by === userId;
  const isCharged = entry.status === "charged";
  const hasRefund = (entry.reversal_cents ?? 0) > 0;
  const chargeCents = parseNoShowAmount(chargeAmount);
  const refundCents = parseNoShowAmount(refundAmount);
  const corrections = entry.charge_corrections ?? [];
  const correctedCents = correction ? parseNoShowAmount(correction.amount) : null;
  const reviewerName = staffName.trim();
  const correctionProblem = !reviewerName ? "Enter your staff name."
    : correctedCents === null ? "Enter a valid charge amount greater than zero (for example, 10.00)."
    : correctedCents === entry.charge_cents ? "Enter an amount different from the current charge."
    : correctedCents < (entry.reversal_cents ?? 0) ? "The corrected charge cannot be less than the recorded refund."
    : !correction?.reason.trim() ? "Enter a reason for the correction."
    : null;
  const canSave = !busy && !!reviewerName;

  useEffect(() => {
    if (showNamePrompt) reviewNameInput.current?.focus();
  }, [showNamePrompt]);

  async function update(action: Action) {
    if (busy) return;
    if (action === "correct_charge" && correctionProblem) {
      setError(correctionProblem);
      return;
    }
    if (!reviewerName && action !== "release") return;
    if (action === "charged") {
      if (chargeCents === null || !window.confirm(`Record a ${noShowMoney(chargeCents)} charge already made for ${entry.player_name} in your billing system?`)) return;
    }
    if (action === "correct_charge" && (!correction || correctedCents === null ||
      !window.confirm(`Update the recorded charge to ${noShowMoney(correctedCents)}? This does not charge or refund the player in PodPlay.`))) return;
    if (action === "refund" && !window.confirm(`Record that ${entry.player_name} was already refunded in your billing system?`)) return;
    if (action === "release" && !window.confirm("Release this review so someone else can take it? Only release it if no charge was made.")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/open-play-no-shows/" + entry.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action, staffName: reviewerName, claimedAt: entry.claimed_at, reason: action === "correct_charge" ? correction?.reason : reason,
          amount: action === "charged" ? chargeAmount : action === "refund" ? refundAmount : action === "correct_charge" ? correction?.amount : undefined,
          correctionVersion: correction?.version, expectedStatus: correction?.status,
          notes: noteDraft?.text, notesUpdatedAt: noteDraft?.version,
        }),
      });
      const data = await response.json();
      if (response.status === 409) router.refresh();
      if (!response.ok) throw new Error(data.error || "Unable to update the review.");
      if (action === "correct_charge") {
        setCorrection(null);
        setMessage("Charge amount corrected.");
      } else if (action === "note") {
        setNoteDraft(null);
        setMessage("Notes saved.");
      } else {
        setReason("");
        setChargeAmount(defaultChargeAmount);
        setRefundAmount("");
      }
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to update the review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        {grouped ? (
          <h3 className="font-bold">{sessionDate.format(new Date(entry.session_date + "T00:00:00Z"))}</h3>
        ) : (
          <>
            <h3 className="break-words font-bold">{entry.player_name}</h3>
            <p className="break-all text-sm text-zinc-400">{entry.player_email ?? "No email in the export. Verify the player in PodPlay."}</p>
          </>
        )}
        {entry.session_time && <p className="mt-2 text-sm text-zinc-300">{entry.session_name}</p>}
        {(!grouped || entry.session_time) && (
          <p className={`text-sm text-zinc-400 ${entry.session_time ? "" : "mt-2"}`}>
            {!grouped && sessionDate.format(new Date(entry.session_date + "T00:00:00Z"))}
            {!grouped && entry.session_time && " · "}
            {entry.session_time && sessionTime.format(new Date("2000-01-01T" + entry.session_time + "Z"))}
          </p>
        )}
      </div>
      <div className="space-y-3">
        {isPending && !entry.claimed_by && (
          <>
            <button ref={startReviewButton} type="button" className={actionButton} disabled={busy}
              aria-expanded={showNamePrompt} onClick={() => {
                if (showNamePrompt) {
                  setShowNamePrompt(false);
                } else if (reviewerName) void update("claim");
                else setShowNamePrompt(true);
              }} aria-label={`Start review for ${entry.player_name}`}>
              {busy ? "Starting review…" : "Start review"}
            </button>
            {showNamePrompt && (
              <form className="space-y-2 rounded-lg border border-zinc-700 bg-zinc-950/60 p-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!canSave) return;
                  setShowNamePrompt(false);
                  void update("claim");
                }}>
                <label className="block text-sm font-semibold">
                  Your staff name
                  <input ref={reviewNameInput} value={staffName} className={textField} autoComplete="name"
                    onChange={(event) => setStaffName(event.target.value)}
                    placeholder="First and last name" maxLength={100} required />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={actionButton} disabled={!canSave}>Confirm review</button>
                  <button type="button" className={actionButton} onClick={() => {
                    setShowNamePrompt(false);
                    startReviewButton.current?.focus();
                  }}>Cancel</button>
                </div>
              </form>
            )}
          </>
        )}
        {isPending && entry.claimed_by && (
          <p className="text-sm font-semibold text-blue-300">In review by {entry.staff_name}</p>
        )}
        {(isCharged || hasRefund) && (
          <div className="text-sm">
            <p className="font-bold text-green-300">
              Charged {entry.charge_cents === null ? "(amount unrecorded)" : noShowMoney(entry.charge_cents)} by {entry.staff_name}
            </p>
            {entry.resolved_at && <p className="text-zinc-300">{reviewedAt.format(new Date(entry.resolved_at))} PT</p>}
          </div>
        )}
        {(entry.status === "reversed" || entry.status === "skipped") && (
          <div className="text-sm">
            <p className="font-bold text-amber-300">
              {hasRefund ? `Refunded ${noShowMoney(entry.reversal_cents ?? 0)}` : "Exception · No charge"}
              {" · "}{entry.reversal_staff_name ?? entry.staff_name}
            </p>
            {(entry.reversed_at || entry.resolved_at) && (
              <p className="text-zinc-300">Recorded {reviewedAt.format(new Date((entry.reversed_at ?? entry.resolved_at)!))} PT</p>
            )}
            <p className="mt-2 whitespace-pre-wrap break-words text-zinc-300">{entry.reversal_reason ?? entry.skip_reason}</p>
          </div>
        )}
        {isPending && isMyReview && (
          <>
            <form onSubmit={(event) => { event.preventDefault(); void update("charged"); }} className="space-y-2">
              <label className="block text-sm">Amount already charged (USD)
                <input inputMode="decimal" className={textField} maxLength={8} value={chargeAmount}
                  onChange={(event) => setChargeAmount(event.target.value)} required />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={actionButton} disabled={!canSave || chargeCents === null}>Record charge</button>
                <button type="button" className={actionButton} disabled={busy} onClick={() => void update("release")}>Release review</button>
              </div>
            </form>
            <details className="rounded-lg border border-zinc-700 p-3">
              <summary className="cursor-pointer text-sm font-semibold">Record exception</summary>
              <form onSubmit={(event) => { event.preventDefault(); void update("exception"); }} className="mt-3 space-y-2">
                <label className="block text-sm">Reason for the exception
                  <textarea className={textField} value={reason} onChange={(event) => setReason(event.target.value)}
                    required rows={2} maxLength={500} placeholder="For example, attended and forgot to check in." />
                </label>
                <button type="submit" className={actionButton} disabled={!canSave || !reason.trim()}>Save exception</button>
              </form>
            </details>
          </>
        )}
        {(isCharged || hasRefund) && corrections.length > 0 && (
          <details className="rounded-lg border border-zinc-700 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Charge correction history ({corrections.length})</summary>
            <ul className="mt-2 space-y-2">
              {[...corrections].reverse().map((change, index) => (
                <li key={index} className="break-words text-zinc-300">
                  <p>{change.previous_cents === null ? "Unrecorded" : noShowMoney(change.previous_cents)} to {noShowMoney(change.corrected_cents)}</p>
                  <p className="text-xs text-zinc-400">{change.staff_name} · {reviewedAt.format(new Date(change.corrected_at))} PT</p>
                  <p className="whitespace-pre-wrap">{change.reason}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        {canManage && (isCharged || hasRefund) && (
          correction ? (
            <form className="space-y-2 rounded-lg border border-zinc-700 p-3" onSubmit={(event) => {
              event.preventDefault(); void update("correct_charge");
            }}>
              <p className="text-sm text-zinc-300">Record the actual amount charged in PodPlay. This will not process a new payment or refund.</p>
              <label className="block text-sm">Your staff name
                <input value={staffName} onChange={(event) => setStaffName(event.target.value)} className={textField}
                  placeholder="First and last name" maxLength={100} autoComplete="name" required />
              </label>
              <label className="block text-sm">Corrected charge (USD)
                <input inputMode="decimal" className={textField} maxLength={8} value={correction.amount}
                  required onChange={(event) => setCorrection({ ...correction, amount: event.target.value })} />
              </label>
              <label className="block text-sm">Reason for correction
                <textarea className={textField} value={correction.reason} rows={2} required maxLength={500}
                  onChange={(event) => setCorrection({ ...correction, reason: event.target.value })} />
              </label>
              {correctionProblem && <p className="text-sm text-amber-300">{correctionProblem}</p>}
              {entry.charge_cents !== null && correctedCents !== null && correctedCents !== entry.charge_cents &&
                <p className="text-sm text-zinc-300">Previous: {noShowMoney(entry.charge_cents)} · Corrected: {noShowMoney(correctedCents)}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="submit" className={actionButton} disabled={busy}>{busy ? "Saving…" : "Save correction"}</button>
                <button type="button" className={actionButton} disabled={busy} onClick={() => setCorrection(null)}>Cancel</button>
              </div>
            </form>
          ) : (
            <button type="button" className={actionButton} disabled={busy} onClick={() => setCorrection({
              amount: entry.charge_cents === null ? "" : (entry.charge_cents / 100).toFixed(2),
              reason: "", version: corrections.length, status: entry.status,
            })}>Edit charged amount</button>
          )
        )}
        {isCharged && (
          <details className="rounded-lg border border-zinc-700 p-3">
            <summary className="cursor-pointer text-sm font-semibold">Record reversal</summary>
            <form onSubmit={(event) => { event.preventDefault(); void update("refund"); }} className="mt-3 space-y-2">
              <label className="block text-sm">Amount already refunded (USD)
                <input inputMode="decimal" className={textField} maxLength={8} value={refundAmount}
                  onChange={(event) => setRefundAmount(event.target.value)} placeholder="0.00" required />
              </label>
              <label className="block text-sm">Reason for the reversal
                <textarea className={textField} value={reason} onChange={(event) => setReason(event.target.value)}
                  required rows={2} maxLength={500} placeholder="For example, confirmed the member attended." />
              </label>
              {entry.charge_cents !== null && refundCents !== null && refundCents > entry.charge_cents && (
                <p className="text-sm text-amber-300">The refund cannot exceed the original charge.</p>
              )}
              <button type="submit" className={actionButton}
                disabled={!canSave || !reason.trim() || refundCents === null || (entry.charge_cents !== null && refundCents > entry.charge_cents)}>
                Save reversal
              </button>
            </form>
          </details>
        )}
        {!isPending && (
          <div className="space-y-2 text-sm">
            {entry.notes && <p className="whitespace-pre-wrap break-words text-zinc-300">{entry.notes}</p>}
            {entry.notes_updated_at && <p className="text-xs text-zinc-400">
              Notes edited by {entry.notes_staff_name} · {reviewedAt.format(new Date(entry.notes_updated_at))} PT
            </p>}
            {noteDraft ? (
              <form onSubmit={(event) => { event.preventDefault(); void update("note"); }} className="space-y-2">
                <label className="block">Staff notes
                  <textarea className={textField} value={noteDraft.text} onChange={(event) => {
                    const text = event.target.value;
                    setNoteDraft((draft) => draft && { ...draft, text });
                  }} rows={3} maxLength={2000} />
                </label>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={actionButton} disabled={!canSave}>Save notes</button>
                  <button type="button" className={actionButton} disabled={busy} onClick={() => setNoteDraft(null)}>Cancel</button>
                </div>
              </form>
            ) : (
              <button type="button" className={actionButton} disabled={busy} onClick={() =>
                setNoteDraft({ text: entry.notes ?? "", version: entry.notes_updated_at })}>
                {entry.notes ? "Edit notes" : "Add notes"}
              </button>
            )}
          </div>
        )}
        {message && <p role="status" className="text-sm text-green-300">{message}</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </div>
    </li>
  );
}
