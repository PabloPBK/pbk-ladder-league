"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { stationSessionMs, type StationBroadcast, type StationEmployee, type StationHome, type StationPendingMessage } from "@/lib/data/staff-message-station";
import type { StaffInboxMessage } from "@/lib/data/staff-messaging";
import { beginStationInbox, endStationInbox, openStationMessage } from "./station-actions";
import { PriorityLabel } from "./InboxWorkspace";
import { formatTime, inputClass, panelClass, secondaryClass, submitClass } from "./messaging-styles";

type OpenInbox = { name: string; token: string; messages: StationPendingMessage[]; deadline: number };

const urgencyBorder = {
  low: "border-pbk-line",
  urgent: "border-red-500/80",
  important: "border-pbk-gold/60",
  normal: "border-pbk-line",
};

export function MessageStation({ station, broadcasts }: { station: StationHome; broadcasts: StationBroadcast[] | null }) {
  const router = useRouter();
  const [employee, setEmployee] = useState<StationEmployee | null>(null);
  const [inbox, setInbox] = useState<OpenInbox | null>(null);
  const [detail, setDetail] = useState<StaffInboxMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const tokenRef = useRef<string | null>(null);
  const inboxDeadline = inbox?.deadline;

  useEffect(() => {
    function refresh() {
      if (!document.hidden) router.refresh();
    }
    const interval = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  useEffect(() => {
    return () => {
      request.current += 1;
      if (tokenRef.current) void endStationInbox(tokenRef.current);
    };
  }, []);

  useEffect(() => {
    if (!employee && !inboxDeadline) return;
    function lock() {
      request.current += 1;
      if (tokenRef.current) void endStationInbox(tokenRef.current);
      tokenRef.current = null;
      setInbox(null);
      setDetail(null);
      setEmployee(null);
      setError("");
      setBusy(false);
    }
    function onVisibilityChange() {
      if (document.hidden) lock();
    }
    const timeout = window.setTimeout(lock, inboxDeadline ? Math.max(0, inboxDeadline - Date.now()) : stationSessionMs);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [employee, inboxDeadline]);

  function done() {
    request.current += 1;
    if (tokenRef.current) void endStationInbox(tokenRef.current);
    tokenRef.current = null;
    setInbox(null);
    setDetail(null);
    setEmployee(null);
    setError("");
    setBusy(false);
    router.refresh();
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!employee || busy) return;
    const form = event.currentTarget;
    const pin = String(new FormData(form).get("pin") ?? "");
    form.reset();
    const current = ++request.current;
    const deadline = Date.now() + stationSessionMs;
    setBusy(true);
    setError("");
    try {
      const result = await beginStationInbox(employee.id, pin);
      if (current !== request.current || document.hidden || Date.now() >= deadline) {
        if (result.token) void endStationInbox(result.token);
        return;
      }
      if (result.token && result.messages) {
        tokenRef.current = result.token;
        setInbox({ name: employee.name, token: result.token, messages: result.messages, deadline });
      } else setError(result.error ?? "Unable to unlock.");
    } catch {
      if (current === request.current) setError("Station unavailable. Try again.");
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  async function showMessage(id: string, acknowledge = false, choice?: number) {
    if (!inbox || busy) return;
    const current = ++request.current;
    setBusy(true);
    setError("");
    try {
      const result = await openStationMessage(inbox.token, id, acknowledge, choice);
      if (current !== request.current) return;
      if (result.locked) {
        done();
        return;
      }
      if (result.message && result.messages) {
        setDetail(result.message);
        setInbox({ ...inbox, messages: result.messages });
        router.refresh();
      } else setError(result.error ?? "Message unavailable.");
    } catch {
      if (current === request.current) setError("Message unavailable. Try again.");
    } finally {
      if (current === request.current) setBusy(false);
    }
  }

  return <div className="mx-auto grid max-w-6xl items-start gap-5 lg:grid-cols-2">
    <section className={`${panelClass} lg:col-span-2`} aria-labelledby="station-broadcasts">
      <h2 id="station-broadcasts" className="text-2xl font-bold text-pbk-gold">All-Staff Messages</h2>
      {broadcasts?.length ? <>
        <p className="text-sm text-pbk-muted">
          <a href="#station-inbox" className="font-semibold text-pbk-gold underline">Open your inbox below</a>
          {" to read and acknowledge with your PIN, or acknowledge from your own Staff Communications inbox."}
        </p>
        <ul aria-live="polite" className="grid gap-3 sm:grid-cols-2">
          {broadcasts.map(message => <li key={message.id}
            className={`rounded-xl border border-l-4 bg-pbk-sidebar p-4 ${urgencyBorder[message.priority]}`}>
            <div className="flex flex-wrap items-center gap-2">
              <PriorityLabel priority={message.priority} />
              <span className="text-xs text-pbk-muted">{formatTime(message.sent_at)}</span>
            </div>
            <h3 className="mt-2 break-words text-2xl font-bold">{message.subject}</h3>
            {message.requires_acknowledgment && <p className="mt-2 text-sm font-semibold text-pbk-muted">
              {message.pending_acknowledgments > 0
                ? `${message.pending_acknowledgments} pending in Lynnwood`
                : "Lynnwood acknowledgments complete"}
            </p>}
          </li>)}
        </ul>
      </> : <p className="text-sm text-pbk-muted">{broadcasts ? "No all-staff messages." : "All-staff messages are temporarily unavailable."}</p>}
    </section>

    <section className={panelClass} aria-labelledby="station-announcements">
      <h2 id="station-announcements" className="text-2xl font-bold text-pbk-gold">Important Announcements</h2>
      {station.announcements.length ? <ul className="space-y-3">
        {station.announcements.map(item => <li key={item.id}
          className={`rounded-lg border border-l-4 bg-pbk-sidebar p-4 ${urgencyBorder[item.urgency] ?? urgencyBorder.normal}`}>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words text-xl font-bold">{item.title}</h3>
            <PriorityLabel priority={item.urgency} />
          </div>
          <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{item.body}</p>
        </li>)}
      </ul> : <p className="text-pbk-muted">No important announcements right now.</p>}
    </section>

    <section className={panelClass} aria-labelledby="station-inbox">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="station-inbox" className="text-2xl font-bold">{inbox ? inbox.name : "Pending Messages"}</h2>
        {(employee || inbox) && <button type="button" className={secondaryClass} onClick={done}>Done / Lock</button>}
      </div>
      {!employee && !inbox && (station.employees.length ? <>
        <p className="text-sm text-pbk-muted">Choose your name to read and acknowledge your messages.</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {station.employees.map(person => <li key={person.id}>
            <button type="button" className={`${secondaryClass} w-full justify-between gap-2 text-left`}
              onClick={() => { setEmployee(person); setError(""); }}>
              {person.name}
              {!person.pinReady && <span className="text-xs text-pbk-muted">PIN setup needed</span>}
            </button>
          </li>)}
        </ul>
      </> : <p className="text-pbk-muted">No pending messages.</p>)}
      {employee && !inbox && (employee.pinReady ?
        <form onSubmit={unlock} className="space-y-3">
          <label className="block space-y-1">
            <span>Six-digit PIN for {employee.name}</span>
            <input className={inputClass} name="pin" type="password" inputMode="numeric" autoComplete="off"
              pattern="[0-9]{6}" maxLength={6} required autoFocus disabled={busy} />
          </label>
          <button type="submit" className={submitClass} disabled={busy}>{busy ? "Opening…" : "Open My Messages"}</button>
        </form> : <p>Sign in on your own device and open Staff Communications → Front-Desk PIN to set up your PIN.</p>)}
      {inbox && <>
        {!inbox.messages.length && !detail && <p className="text-pbk-muted">You’re caught up.</p>}
        {inbox.messages.length > 0 && !detail && <ul className="divide-y divide-pbk-line">
          {inbox.messages.map(message => <li key={message.message_id}>
            <button type="button" className="w-full break-words py-3 text-left hover:text-pbk-gold disabled:opacity-50"
              disabled={busy} onClick={() => void showMessage(message.message_id)}>
              <span className="block font-semibold">{message.subject}</span>
              <span className="text-sm text-pbk-muted">{message.response_pending ? "Response needed" : message.requires_acknowledgment && !message.acknowledged_at ? "Acknowledgment required" : "Unread"}</span>
            </button>
          </li>)}
        </ul>}
        {detail && <article className="space-y-3 rounded-lg border border-pbk-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words text-lg font-bold">{detail.subject}</h3>
            <PriorityLabel priority={detail.priority} />
          </div>
          <p className="text-sm text-pbk-muted">{detail.sender_name} · {formatTime(detail.sent_at)}</p>
          <p className="whitespace-pre-wrap break-words leading-relaxed">{detail.body}</p>
          {detail.url && <p className="break-all text-sm text-pbk-muted">{detail.url}</p>}
          {detail.response_options.length === 3 && <div className="space-y-2 rounded-lg border border-pbk-line p-3">
            <p className="font-semibold">Your response</p>
            {detail.response_closed ? <p className="text-sm text-pbk-muted">Responses closed.{detail.response_choice != null ? " Your response: " + detail.response_options[detail.response_choice - 1] : ""}</p>
              : <div className="flex flex-wrap gap-2">{detail.response_options.map((option, index) => <button type="button" key={index}
                aria-pressed={detail.response_choice === index + 1} disabled={busy}
                className={detail.response_choice === index + 1 ? submitClass : secondaryClass}
                onClick={() => void showMessage(detail.message_id, false, index + 1)}>{option}{detail.response_choice === index + 1 ? " ✓" : ""}</button>)}</div>}
            {!detail.response_closed && detail.response_choice != null && <p role="status" className="text-sm text-emerald-300">Response saved: {detail.response_options[detail.response_choice - 1]}</p>}
          </div>}
          <div className="flex flex-wrap items-center gap-2">
            {detail.requires_acknowledgment && (detail.acknowledged_at
              ? <p role="status" className="text-sm text-emerald-300">Acknowledged</p>
              : <button type="button" className={submitClass} disabled={busy}
                  onClick={() => void showMessage(detail.message_id, true)}>Acknowledge</button>)}
            <button type="button" className={secondaryClass} disabled={busy} onClick={() => setDetail(null)}>Back to Messages</button>
          </div>
        </article>}
      </>}
      {error && <p role="alert" className="text-red-200">{error}</p>}
    </section>
  </div>;
}
