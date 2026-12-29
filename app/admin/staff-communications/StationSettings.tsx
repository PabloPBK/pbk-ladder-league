"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { boardDisplayDurations, boardUrgencyLevels, type BoardDisplayDays, type ManagedStationAnnouncement } from "@/lib/data/staff-message-station";
import { staffMessageUrl, type AudienceEmployee } from "@/lib/data/staff-messaging";
import { RecipientSelector } from "./RecipientSelector";
import { ResponseOptions } from "./ResponseOptions";
import { saveMessageDraft } from "./message-actions";
import { PriorityLabel } from "./InboxWorkspace";
import { MessagingForm } from "./MessagingForm";
import { changeStationAnnouncement, editBoardAnnouncement, saveStationPin } from "./station-actions";
import { formatTime, inputClass, panelClass, secondaryClass, submitClass } from "./messaging-styles";

function Feedback({ state }: { state: { error?: string; message?: string } }) {
  return <>
    {state.error && <p role="alert" className="text-sm text-red-200">{state.error}</p>}
    {state.message && <p role="status" className="text-sm text-emerald-300">{state.message}</p>}
  </>;
}

export function StationPinSettings({ configured }: { configured: boolean }) {
  const [state, submit, busy] = useActionState(saveStationPin, {});
  return <section className={`${panelClass}${configured ? "" : " border-pbk-gold/60"}`} aria-label="Front-Desk PIN">
    {!configured && <p className="text-sm">
      Set a six-digit PIN to open and acknowledge your pending messages at either Lynnwood front desk.
    </p>}
    <details className="space-y-3">
      <summary className={configured ? "cursor-pointer font-bold" : `${submitClass} inline-flex cursor-pointer items-center`}>
        {configured ? "Change Front-Desk PIN" : "Set Front-Desk PIN"}
      </summary>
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
    </details>
  </section>;
}

function BoardDurationSelect({ name, days, disabled }: {
  name: string; days?: BoardDisplayDays; disabled?: boolean;
}) {
  return <label className="block max-w-xs space-y-1 text-sm font-semibold"><span>Display duration</span>
    <select name={name} className={inputClass} defaultValue={String(days ?? "indefinite")} disabled={disabled}>
      {boardDisplayDurations.map(({ days, label }) =>
        <option key={label} value={String(days ?? "indefinite")}>{label}</option>)}
    </select>
  </label>;
}

export function MessageBoardOptions({ selected, days }: { selected?: boolean; days?: BoardDisplayDays }) {
  const [checked, setChecked] = useState(selected ?? false);
  return <div className="space-y-2 rounded-lg border border-pbk-line p-3 text-sm">
    <label className="flex min-h-10 items-center gap-2 font-semibold">
      <input name="post_to_lynnwood_board" type="checkbox" aria-describedby="lynnwood-board-description"
        checked={checked} onChange={event => setChecked(event.target.checked)} />Post to Lynnwood Employee Board
    </label>
    <p id="lynnwood-board-description" className="text-pbk-muted">
      Leave recipients empty to post only to the board. Board posts allow 120 characters for the subject and 1,200 for the message.
    </p>
    <div hidden={!checked}>
      <BoardDurationSelect name="lynnwood_board_display_days" days={days} disabled={!checked} />
    </div>
  </div>;
}

function AnnouncementEditor({ item }: { item: ManagedStationAnnouncement }) {
  return <details className="space-y-3 rounded-lg border border-pbk-line p-3">
    <summary className="cursor-pointer font-semibold">Edit Announcement</summary>
    <MessagingForm action={editBoardAnnouncement}>
      <input type="hidden" name="target" value={item.id} />
      <input type="hidden" name="revision" value={item.revision} />
      <label className="block space-y-1 text-sm font-semibold"><span>Title</span>
        <input name="title" defaultValue={item.title} className={inputClass} maxLength={120} required />
      </label>
      <label className="block space-y-1 text-sm font-semibold"><span>Announcement</span>
        <textarea name="body" defaultValue={item.body} className={inputClass} rows={3} maxLength={1200} required />
      </label>
      <label className="block max-w-xs space-y-1 text-sm font-semibold"><span>Urgency</span>
        <select name="urgency" className={inputClass} defaultValue={item.urgency}>
          {boardUrgencyLevels.map(level => <option key={level.id} value={level.id}>{level.label}</option>)}
        </select>
      </label>
      <button className={submitClass}>Save Changes</button>
    </MessagingForm>
  </details>;
}

export function EmployeeBoard({ announcements, audience, emailAvailable }: {
  announcements: ManagedStationAnnouncement[]; audience: AudienceEmployee[] | null; emailAvailable: boolean;
}) {
  const router = useRouter();
  const [state, submit, busy] = useActionState(changeStationAnnouncement, {});
  const [deliveryState, preview, previewing] = useActionState(saveMessageDraft, {});
  const [sendToEmployees, setSendToEmployees] = useState(false);
  const [shareOnBoard, setShareOnBoard] = useState(false);
  const posting = sendToEmployees ? previewing : busy;
  useEffect(() => {
    const refresh = window.setInterval(() => router.refresh(), 30_000);
    return () => window.clearInterval(refresh);
  }, [router]);
  return <section className={panelClass} aria-labelledby="employee-board-heading">
    <h2 id="employee-board-heading" className="text-xl font-bold">Lynnwood Employee Board</h2>
    <p className="text-sm text-pbk-muted">Announcements are visible to anyone who can see the front-desk screen.</p>
    <details className="space-y-3 rounded-lg border border-pbk-line p-3">
      <summary className="cursor-pointer font-semibold">Post an announcement</summary>
      <form action={sendToEmployees ? preview : submit} className="space-y-3">
        <label className="block space-y-1 text-sm font-semibold"><span>Title</span>
          <input name="title" className={inputClass} maxLength={120} required disabled={posting} />
        </label>
        <label className="block space-y-1 text-sm font-semibold"><span>Announcement</span>
          <textarea name="body" className={inputClass} rows={3} maxLength={1200} required disabled={posting} />
        </label>
        {audience && <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={sendToEmployees} disabled={posting}
            onChange={event => {
              setSendToEmployees(event.target.checked);
              setShareOnBoard(false);
            }} />Send to employees
        </label>}
        {sendToEmployees && audience && <>
          <input type="hidden" name="source" value="employee_board" />
          <RecipientSelector audience={audience} acknowledgment={{}} requireByDefault />
          <ResponseOptions />
          <p className="text-sm text-pbk-muted">
            Selected employees who have email notifications enabled get an email. Employees with a staff login can acknowledge from their inbox or use their PIN at either Lynnwood front desk.
          </p>
          <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" name="post_to_lynnwood_board" checked={shareOnBoard} disabled={posting}
              onChange={event => setShareOnBoard(event.target.checked)} />Also display on the shared Employee Board
          </label>
          {shareOnBoard && <p className="text-sm text-pbk-muted">Anyone who can see the front-desk screen can read the title and announcement.</p>}
          {!emailAvailable && <p role="status" className="text-sm text-amber-200">Email notifications are temporarily unavailable.</p>}
        </>}
        <div className="flex flex-wrap items-end gap-3">
          <label className="block max-w-xs space-y-1 text-sm font-semibold"><span>Urgency</span>
            <select name="urgency" className={inputClass} defaultValue="normal" disabled={posting}>
              {boardUrgencyLevels.map(level => <option key={level.id} value={level.id}>{level.label}</option>)}
            </select>
          </label>
          {(!sendToEmployees || shareOnBoard) && <BoardDurationSelect name="duration" disabled={posting} />}
          <button className={submitClass} disabled={posting || (sendToEmployees && !emailAvailable)}>
            {posting ? "Saving…" : sendToEmployees ? "Preview and Confirm Recipients" : "Post Announcement"}
          </button>
        </div>
      </form>
    </details>
    <Feedback state={sendToEmployees ? deliveryState : state} />
    {announcements.length ? <ul className="divide-y divide-pbk-line">
      {announcements.map(item => <li key={item.revision ?? item.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="break-words font-semibold">{item.title}</h3>
          <PriorityLabel priority={item.urgency} />
        </div>
        <p className="whitespace-pre-wrap break-words text-sm">{item.body}</p>
        <p className="text-sm text-pbk-muted">{item.expires_at ? `Expires ${formatTime(item.expires_at)}` : "Displayed until removed"}</p>
        {item.can_remove && <>
          {item.message_id ? audience !== null && <Link className={secondaryClass}
            href={staffMessageUrl({ tab: "sent", message: item.message_id, edit: item.message_id })}>Edit Message</Link>
            : <AnnouncementEditor item={item} />}
          <form action={submit}>
            <button name="retire" value={item.id} className={secondaryClass} disabled={busy}>Remove</button>
          </form>
        </>}
      </li>)}
    </ul> : <p className="text-sm text-pbk-muted">There are no active announcements.</p>}
  </section>;
}
