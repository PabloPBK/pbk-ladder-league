"use client";

import { useActionState } from "react";
import type { ManagedStationAnnouncement } from "@/lib/data/staff-message-station";
import { changeStationAnnouncement, saveStationPin } from "./station-actions";
import { formatTime, inputClass, panelClass, secondaryClass, submitClass } from "./messaging-styles";

function Feedback({ state }: { state: { error?: string; message?: string } }) {
  return <>
    {state.error && <p role="alert" className="text-sm text-red-200">{state.error}</p>}
    {state.message && <p role="status" className="text-sm text-emerald-300">{state.message}</p>}
  </>;
}

export function StationPinSettings({ configured }: { configured: boolean }) {
  const [state, submit, busy] = useActionState(saveStationPin, {});
  return <details className={panelClass}>
    <summary className="cursor-pointer font-bold">Front-Desk PIN</summary>
    <p className="text-sm text-pbk-muted">Use your own six-digit PIN to open your pending messages on the Lynnwood front-desk computer.</p>
    <form action={submit} className="grid max-w-xl gap-3 sm:grid-cols-2">
      <label className="space-y-1 text-sm font-semibold"><span>{configured ? "New PIN" : "Choose a PIN"}</span>
        <input name="pin" className={inputClass} type="password" inputMode="numeric" autoComplete="new-password"
          pattern="[0-9]{6}" maxLength={6} required disabled={busy} />
      </label>
      <label className="space-y-1 text-sm font-semibold"><span>Confirm PIN</span>
        <input name="confirm_pin" className={inputClass} type="password" inputMode="numeric" autoComplete="new-password"
          pattern="[0-9]{6}" maxLength={6} required disabled={busy} />
      </label>
      <button className={submitClass} disabled={busy}>{busy ? "Saving…" : "Save PIN"}</button>
    </form>
    <Feedback state={state} />
  </details>;
}

export function StationAnnouncementSettings({ announcements }: { announcements: ManagedStationAnnouncement[] }) {
  const [state, submit, busy] = useActionState(changeStationAnnouncement, {});
  return <details className={panelClass}>
    <summary className="cursor-pointer font-bold">Lynnwood Front-Desk Announcements</summary>
    <p className="text-sm text-pbk-muted">Announcements are visible to anyone who can see the front-desk screen.</p>
    <form action={submit} className="space-y-3">
      <label className="block space-y-1 text-sm font-semibold"><span>Title</span>
        <input name="title" className={inputClass} maxLength={120} required disabled={busy} />
      </label>
      <label className="block space-y-1 text-sm font-semibold"><span>Announcement</span>
        <textarea name="body" className={inputClass} rows={3} maxLength={1200} required disabled={busy} />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="block space-y-1 text-sm font-semibold"><span>Display duration</span>
          <select name="duration" className={inputClass} defaultValue="indefinite" disabled={busy}>
            <option value="indefinite">Until removed</option>
            <option value="1">24 hours</option>
            <option value="7">7 days</option>
          </select>
        </label>
        <button className={submitClass} disabled={busy}>{busy ? "Saving…" : "Post Announcement"}</button>
      </div>
    </form>
    <Feedback state={state} />
    {announcements.length > 0 && <ul className="divide-y divide-pbk-line">
      {announcements.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="min-w-0">
          <p className="break-words font-semibold">{item.title}</p>
          <p className="text-sm text-pbk-muted">{item.expires_at ? `Expires ${formatTime(item.expires_at)}` : "Displayed until removed"}</p>
        </div>
        {item.can_remove && <form action={submit}>
          <button name="retire" value={item.id} className={secondaryClass} disabled={busy}>Remove</button>
        </form>}
      </li>)}
    </ul>}
  </details>;
}
