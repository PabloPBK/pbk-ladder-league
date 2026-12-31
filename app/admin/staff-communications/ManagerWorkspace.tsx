import Link from "next/link";
import { boardDisplayDurationLabel, boardUrgencyLevels } from "@/lib/data/staff-message-station";
import { communicationPriorities } from "@/lib/data/staff-communications";
import { messageLocation, acknowledgmentMode, acknowledgmentRecipients, newStaffMessageUrl, staffMessageUrl, type AudienceEmployee, type StaffEmailDelivery, type StaffMessage, type StaffMessageRecipient } from "@/lib/data/staff-messaging";
import { listManagedMessages } from "@/lib/server/staff-messaging";
import { AcknowledgmentSelector } from "./AcknowledgmentSelector";
import { MessageBody, MessagePagination, PriorityLabel } from "./InboxWorkspace";
import { MessagingForm } from "./MessagingForm";
import { RecipientSelector } from "./RecipientSelector";
import { ResponseOptions } from "./ResponseOptions";
import { MessageBoardOptions } from "./StationSettings";
import { deleteMessageDraft, deleteSentMessage, editSentMessage, remindMessageRecipients, saveMessageDraft, sendMessageDraft, updateProviderStatuses, updateSentArchive } from "./message-actions";
import { formatTime, inputClass, panelClass, secondaryClass, submitClass } from "./messaging-styles";

export async function ManagedMessageList({ kind, page, author }: {
  kind: "drafts" | "sent" | "archived" | "acknowledgments"; page: number; author: string | null;
}) {
  const messages = await listManagedMessages(kind, page, author);
  const tab = kind === "archived" ? "archive" : kind;
  const title = { drafts: "Drafts", sent: "Sent Messages", archived: "Archived Sent Messages", acknowledgments: "Acknowledgment Reports" }[kind];
  return <section className={panelClass} aria-label={title}>
    <h2 className="text-xl font-bold">{title}</h2>
    {messages.length ? <ul className="divide-y divide-pbk-line">
      {messages.map(message => <li key={message.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
        <Link prefetch={false} href={staffMessageUrl(kind === "drafts" ? { tab, edit: message.id, page }
          : kind === "archived" ? { tab, report: message.id, page } : { tab, message: message.id, page })}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-2 py-1 hover:text-pbk-gold">
          <span className="min-w-0 flex-1 break-words font-semibold">{message.subject}</span>
          {message.response_options?.length === 3 && <span className="text-xs font-semibold text-pbk-gold">Responses</span>}
          <PriorityLabel priority={message.priority} />
          <span className="text-xs text-pbk-muted">{formatTime(message.sent_at ?? message.updated_at)}</span>
        </Link>
        {(kind === "sent" || kind === "archived" || kind === "acknowledgments") && <div className="flex flex-wrap items-start gap-2">
          <SentEditLink message={message} compact />
          <SentDeleteForm message={message} compact />
        </div>}
      </li>)}
    </ul> : <div className="space-y-3">
      <p className="text-sm text-pbk-muted">No messages here yet.</p>
      {page === 0 && (kind === "sent" || kind === "drafts") && <Link href={newStaffMessageUrl}
        className={`${submitClass} inline-flex min-h-11 items-center`}>Create your first message</Link>}
    </div>}
    <MessagePagination tab={tab} page={page} count={messages.length} />
  </section>;
}

function SentEditLink({ message, compact = false }: { message: Pick<StaffMessage, "id" | "archived_at">; compact?: boolean }) {
  return !message.archived_at && <Link className={compact ? "inline-flex rounded-lg border border-pbk-line px-3 py-2 text-xs font-semibold hover:bg-pbk-sidebar" : secondaryClass} prefetch={false}
    href={staffMessageUrl({ tab: "sent", message: message.id, edit: message.id })}>{compact ? "Edit" : "Edit Message"}</Link>;
}

function SentDeleteForm({ message, compact = false }: {
  message: Pick<StaffMessage, "id" | "revision" | "subject" | "archived_at">; compact?: boolean;
}) {
  return <MessagingForm action={deleteSentMessage}
    confirm={`Delete “${message.subject}” for everyone? This removes the message from staff inboxes and the Employee Board, stops queued notifications, and cannot be undone here. Emails already sent or being delivered cannot be recalled.`}>
    <input type="hidden" name="target" value={message.id} />
    <input type="hidden" name="revision" value={message.revision} />
    {message.archived_at && <input type="hidden" name="return_to" value="archive" />}
    <button type="submit" className={`inline-flex rounded-lg border border-red-800 text-red-300 font-semibold hover:bg-red-950 disabled:opacity-50 ${compact ? "px-3 py-2 text-xs" : "px-4 py-2 text-sm"}`}>
      {compact ? "Delete" : "Delete Message"}
    </button>
  </MessagingForm>;
}

export function SentMessageEditor({ message, recipients }: { message: StaffMessage; recipients: StaffMessageRecipient[] }) {
  return <section className={panelClass} aria-label="Edit Sent Message">
    <h2 className="text-xl font-bold">Edit Sent Message</h2>
    <p className="text-sm text-pbk-muted">Updates apply to the existing message in staff inboxes and the Employee Board. Recipients, responses, acknowledgments, and email history are kept. Previously sent emails will not change.</p>
    <MessagingForm key={message.revision} action={editSentMessage}>
      <input type="hidden" name="target" value={message.id} />
      <input type="hidden" name="revision" value={message.revision} />
      {message.post_to_lynnwood_board && <input type="hidden" name="post_to_lynnwood_board" value="on" />}
      <label className="grid gap-1 text-sm font-semibold">Subject
        <input className={inputClass} name="subject" defaultValue={message.subject} maxLength={message.post_to_lynnwood_board ? 120 : 180} required />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Message
        <textarea className={inputClass} name="body" defaultValue={message.body} maxLength={message.post_to_lynnwood_board ? 1200 : 20000} rows={5} required />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Link (optional)
        <input className={inputClass} name="url" type="url" defaultValue={message.url ?? ""} maxLength={2048} />
      </label>
      <label className="grid max-w-xs gap-1 text-sm font-semibold">Urgency
        <select className={inputClass} name="priority" defaultValue={message.priority}>
          {boardUrgencyLevels.map(level => <option key={level.id} value={level.id}>{level.label}</option>)}
        </select>
      </label>
      {message.response_options.length === 3 && <p className="text-sm text-pbk-muted">Response options: {message.response_options.join(" / ")}. Choices are locked after sending to preserve responses.</p>}
      {recipients.length > 0 && <AcknowledgmentSelector
        recipients={recipients.map(person => ({id:person.employee_id,name:person.employee_name}))}
        options={{initialMode: acknowledgmentMode(message), employeeIds: message.acknowledgment_employees}} />}
      <div className="flex flex-wrap gap-2">
        <button className={submitClass}>Save Changes</button>
        <Link className={secondaryClass} href={staffMessageUrl({ tab: "sent", message: message.id })}>Cancel</Link>
      </div>
    </MessagingForm>
  </section>;
}

export function SentMessage({ message, recipients = [] }: { message: StaffMessage; recipients?: StaffMessageRecipient[] }) {
  return <article className={panelClass} aria-labelledby="sent-message-summary">
    <div className="flex flex-wrap items-center gap-2">
      <h2 id="sent-message-summary" className="min-w-0 break-words text-xl font-bold">{message.subject}</h2>
      <PriorityLabel priority={message.priority} />
    </div>
    <p className="text-sm text-pbk-muted">{message.sender_name} · Sent {formatTime(message.sent_at)}
      {message.sent_at && message.updated_at !== message.sent_at && <> · Updated {formatTime(message.updated_at)}</>}
    </p>
    {messageLocation(message) && <p className="font-semibold text-pbk-gold">Sent to {messageLocation(message)}</p>}
    {message.post_to_lynnwood_board && <p className="text-sm text-pbk-muted">Posted to the Lynnwood Employee Board.</p>}
    <MessageBody body={message.body} url={message.url} />
    <ResponseResults message={message} recipients={recipients} />
    <div className="flex flex-wrap items-start gap-3">
      <SentEditLink message={message} />
      <SentDeleteForm message={message} />
    </div>
  </article>;
}

export function DraftEditor({ draft, audience, emailAvailable }: {
  draft?: StaffMessage; audience: AudienceEmployee[]; emailAvailable: boolean;
}) {
  return <section className={panelClass} aria-label={draft ? "Edit Draft" : "Compose Message"}>
    <h2 className="text-xl font-bold">{draft ? "Edit Draft" : "Compose Message"}</h2>
    <MessagingForm key={draft?.revision ?? "new"} action={saveMessageDraft}>
      {draft && <>
        <input type="hidden" name="target" value={draft.id} />
        <input type="hidden" name="revision" value={draft.revision} />
      </>}
      <RecipientSelector audience={audience} acknowledgment={draft
        ? {initialMode: acknowledgmentMode(draft), employeeIds: draft.acknowledgment_employees} : {}} saved={draft && {
        audience_mode: draft.audience_mode, audience_all: draft.audience_all,
        audience_facilities: draft.audience_facilities, audience_positions: draft.audience_positions,
        audience_employees: draft.audience_employees,
      }} />
      <label className="grid gap-1 text-sm font-semibold">Subject
        <input name="subject" defaultValue={draft?.subject} required maxLength={180} className={inputClass} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Message
        <textarea name="body" defaultValue={draft?.body} required maxLength={20000} rows={6} className={inputClass} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Link (optional)
        <input name="url" type="url" defaultValue={draft?.url ?? ""} maxLength={2048} className={inputClass} />
      </label>
      <ResponseOptions options={draft?.response_options} />
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input name="notify_by_email" type="checkbox" defaultChecked={emailAvailable && draft?.notify_by_email}
            disabled={!emailAvailable} />Notify by email
        </label>
      </div>
      <p className="text-sm text-pbk-muted">Messages sent to all employees appear on both Lynnwood front desk stations.</p>
      {!emailAvailable && <p className="text-sm text-pbk-muted">Email notifications are unavailable until application email is configured.</p>}
      <MessageBoardOptions selected={draft?.post_to_lynnwood_board} days={draft?.lynnwood_board_display_days} />
      <details className="text-sm">
        <summary className="cursor-pointer font-semibold">Priority</summary>
        <label className="mt-2 grid max-w-xs gap-1 font-semibold">Message priority
          <select name="priority" defaultValue={draft?.priority ?? "normal"} className={inputClass}>
            {communicationPriorities.map(priority => <option key={priority} value={priority}>
              {priority === "low" ? "Low Level" : priority[0].toUpperCase() + priority.slice(1)}
            </option>)}
          </select>
        </label>
      </details>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="intent" value="save" className={secondaryClass}>Save Draft</button>
        <button type="submit" name="intent" value="preview" className={submitClass}>Save and Preview</button>
      </div>
    </MessagingForm>
    {draft && <MessagingForm action={deleteMessageDraft} confirm={`Delete the draft “${draft.subject}”?`}>
      <input type="hidden" name="target" value={draft.id} />
      <input type="hidden" name="revision" value={draft.revision} />
      <button type="submit" className="rounded-lg border border-red-400/50 px-4 py-2 text-sm font-semibold text-red-300">Delete Draft</button>
    </MessagingForm>}
  </section>;
}

export function DraftPreview({ draft, recipients, emailAvailable }: {
  draft: StaffMessage; recipients: AudienceEmployee[]; emailAvailable: boolean;
}) {
  const emails = recipients.filter(recipient => recipient.email_opted_in).length;
  const hasRecipients = recipients.length > 0;
  const acknowledgmentPeople = acknowledgmentRecipients(recipients, draft);
  const acknowledgmentIds = new Set(acknowledgmentPeople.map(person => person.id));
  const invalidAcknowledgment = acknowledgmentMode(draft) === "selected" &&
    (acknowledgmentPeople.length === 0 || draft.acknowledgment_employees.some(id => !acknowledgmentIds.has(id)));
  const boardOnly = draft.post_to_lynnwood_board && !hasRecipients;
  const emailRequested = hasRecipients && draft.notify_by_email;
  const responseRequired = draft.response_options.length === 3;
  const canSend = (hasRecipients || boardOnly) && (!responseRequired || hasRecipients) && !invalidAcknowledgment && (!emailRequested || emailAvailable);
  return <section className={panelClass} aria-label="Message Preview">
    <h2 className="text-xl font-bold">Message Preview</h2>
    {messageLocation(draft) && <p className="rounded-lg border border-pbk-gold/50 p-3 font-bold text-pbk-gold">
      {messageLocation(draft)} · {recipients.length} unique {recipients.length === 1 ? "recipient" : "recipients"}
      {draft.notify_by_email && " · " + emails + " email notifications"}
    </p>}
    {messageLocation(draft) === "Poulsbo" && draft.post_to_lynnwood_board &&
      <p role="alert" className="text-amber-200">This message will also appear on the Lynnwood Employee Board. To keep it in Poulsbo, go back and uncheck board posting.</p>}
    <div className="flex flex-wrap items-center gap-2"><p className="break-words font-semibold">{draft.subject}</p><PriorityLabel priority={draft.priority} /></div>
    <MessageBody body={draft.body} url={draft.url} />
    {responseRequired && <div className="rounded-lg border border-pbk-line p-3">
      <p className="mb-2 font-semibold">Recipients choose one response</p>
      <div className="flex flex-wrap gap-2">{draft.response_options.map(option => <span key={option} className={secondaryClass}>{option}</span>)}</div>
      {!hasRecipients && <p className="mt-2 text-sm text-red-300">Add at least one employee recipient to collect responses.</p>}
    </div>}
    {hasRecipients && <p className="text-sm text-pbk-muted">
      {acknowledgmentPeople.length ? `Acknowledgment required for ${acknowledgmentPeople.length}` : "No acknowledgment required"} · {draft.notify_by_email ? `${emails} opted in to email` : "No email notification"}
    </p>}
    {draft.post_to_lynnwood_board && <div className="space-y-1 rounded-lg border border-pbk-gold/60 p-3 text-sm">
      <p className="font-semibold">{boardOnly ? "Board-only post" : "Lynnwood Employee Board"}</p>
      <p>The subject and message will appear on the Lynnwood front-desk screen {draft.lynnwood_board_display_days
        ? `for ${boardDisplayDurationLabel(draft.lynnwood_board_display_days)}` : "until removed"}.</p>
    </div>}
    {hasRecipients && <div className="rounded-lg border border-pbk-line p-3">
      <h3 className="font-semibold">{recipients.length} {recipients.length === 1 ? "recipient" : "recipients"}</h3>
      <ul className="mt-2 max-h-64 space-y-1 overflow-auto text-sm text-pbk-muted">
        {recipients.map(recipient => <li key={recipient.id}>{recipient.name}{draft.notify_by_email && !recipient.email_opted_in && " · Email off"}{acknowledgmentIds.has(recipient.id) && " · Acknowledgment required"}{!recipient.has_login && " · No connected staff login"}</li>)}
      </ul>
    </div>}
    {invalidAcknowledgment && <p className="text-sm text-red-300">Edit the draft to choose who must acknowledge from the recipient list.</p>}
    {acknowledgmentPeople.some(recipient => !recipient.has_login) &&
      <p className="text-sm text-amber-200">Recipients without a connected staff login need their account linked before they can acknowledge.</p>}
    {!hasRecipients && !boardOnly && <p className="text-sm text-red-300">Add a recipient or select the Employee Board.</p>}
    {emailRequested && !emailAvailable && <p className="text-sm text-red-300">Edit the draft to send without email until email is configured.</p>}
    <div className="flex flex-wrap gap-3">
      <Link href={staffMessageUrl({ tab: "drafts", edit: draft.id })} className={secondaryClass}>Back to Draft</Link>
      <MessagingForm key={draft.revision + recipients.map(recipient => recipient.id).join()} action={sendMessageDraft}>
        <input type="hidden" name="target" value={draft.id} />
        <input type="hidden" name="revision" value={draft.revision} />
        {recipients.map(recipient => <input key={recipient.id} type="hidden" name="recipient" value={recipient.id} />)}
        {canSend && <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" name="confirm_recipients" required />
          {boardOnly ? "I confirm this post will appear on the Employee Board."
            : draft.post_to_lynnwood_board ? "I confirm the recipient list and board posting above." : "I confirm the recipient list above."}
        </label>}
        {boardOnly ? <button type="submit" className={submitClass} disabled={!canSend}>Post to Employee Board</button>
          : <button type="submit" className={submitClass} disabled={!canSend}>
          Send to {recipients.length} {recipients.length === 1 ? "Employee" : "Employees"}{draft.post_to_lynnwood_board && " and Post to Board"}
        </button>}
      </MessagingForm>
    </div>
  </section>;
}

const submissionLabels = {
  pending: "Queued", processing: "Submitting", submitted: "Submitted", failed: "Submission failed",
  unconfirmed: "Submission unconfirmed", skipped: "Skipped",
};
const deliveryLabels = {
  delivered: "Delivered", delivery_delayed: "Delivery delayed", bounced: "Bounced",
  complained: "Complaint reported", suppressed: "Suppressed", failed: "Delivery failed",
};

function DeliveryDetail({ delivery }: { delivery: StaffEmailDelivery }) {
  return <li>
    <span>{delivery.kind === "reminder" ? "Reminder" : "Message"} · {submissionLabels[delivery.submission_status]}</span>
    {delivery.delivery_status && <span> · {deliveryLabels[delivery.delivery_status]}</span>}
    {delivery.submitted_at && <span className="block text-xs">Submitted {formatTime(delivery.submitted_at)}</span>}
    {delivery.delivered_at && <span className="block text-xs">Delivery confirmed {formatTime(delivery.delivered_at)}</span>}
    {delivery.last_error && <span className="block text-xs">{delivery.last_error}</span>}
  </li>;
}

function ResponseResults({ message, recipients }: { message: StaffMessage; recipients: StaffMessageRecipient[] }) {
  if (message.response_options.length !== 3) return null;
  const pending = recipients.filter(recipient => recipient.response_choice == null);
  const groups = message.response_options.map((label, index) => ({
    label, people: recipients.filter(recipient => recipient.response_choice === index + 1),
  }));
  return <section className="space-y-3 rounded-lg border border-pbk-line p-4" aria-label="Message responses">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">Responses ({recipients.length - pending.length}/{recipients.length})</h3>
      <span className="text-xs text-pbk-muted">{message.archived_at ? "Responses closed" : "Accepting responses"}</span>
    </div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {[...groups, { label: "No response", people: pending }].map((group, index) =>
        <div key={index} className="min-w-0 rounded-lg border border-pbk-line bg-pbk-sidebar p-3">
          <p className="break-words text-sm font-semibold">{group.label}</p>
          <p className="text-2xl font-bold tabular-nums">{group.people.length}</p>
          {group.people.length > 0 && <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs text-pbk-muted">
            {group.people.map(person => <li key={person.employee_id} className="break-words">{person.employee_name}</li>)}
          </ul>}
        </div>
      )}
    </div>
  </section>;
}

export function SentReport({ message, recipients, emailAvailable }: {
  message: StaffMessage; recipients: StaffMessageRecipient[]; emailAvailable: boolean;
}) {
  const read = recipients.filter(recipient => recipient.read_at).length;
  const requiresAcknowledgment = (recipient: StaffMessageRecipient) => recipient.requires_acknowledgment ?? message.requires_acknowledgment;
  const required = recipients.filter(requiresAcknowledgment);
  const acknowledged = required.filter(recipient => recipient.acknowledged_at).length;
  const deliveries = recipients.flatMap(recipient => recipient.email);
  const submitted = deliveries.filter(delivery => delivery.submission_status === "submitted").length;
  const delivered = deliveries.filter(delivery => delivery.delivered_at).length;
  const unconfirmed = deliveries.filter(delivery => delivery.submission_status === "unconfirmed").length;
  const submissionFailures = deliveries.filter(delivery => delivery.submission_status === "failed").length;
  const failures = deliveries.filter(delivery => delivery.delivery_status && ["bounced", "complained", "suppressed", "failed"].includes(delivery.delivery_status)).length;
  const queued = deliveries.filter(delivery => delivery.submission_status === "pending" || delivery.submission_status === "processing").length;
  return <article className={panelClass} aria-labelledby="sent-message-report">
    <div className="flex flex-wrap items-center gap-2">
      <h2 id="sent-message-report" className="min-w-0 break-words text-xl font-bold">{message.subject}</h2>
      <PriorityLabel priority={message.priority} />
    </div>
    <p className="text-sm text-pbk-muted">{message.sender_name} · Sent {formatTime(message.sent_at)}
      {message.sent_at && message.updated_at !== message.sent_at && <> · Updated {formatTime(message.updated_at)}</>}
    </p>
    {messageLocation(message) && <p className="font-semibold text-pbk-gold">Sent to {messageLocation(message)}</p>}
    {message.post_to_lynnwood_board && <p className="text-sm text-pbk-muted">Posted to the Lynnwood Employee Board.</p>}
    <MessageBody body={message.body} url={message.url} />
    <ResponseResults message={message} recipients={recipients} />
    <dl className="grid gap-3 rounded-lg border border-pbk-line p-3 text-sm sm:grid-cols-3">
      <div><dt className="text-pbk-muted">Recipients</dt><dd className="font-semibold">{recipients.length}</dd></div>
      <div><dt className="text-pbk-muted">Read / unread</dt><dd className="font-semibold">{read} / {recipients.length - read}</dd></div>
      <div><dt className="text-pbk-muted">Acknowledged / pending</dt><dd className="font-semibold">{required.length ? `${acknowledged} / ${required.length - acknowledged}` : "Not required"}</dd></div>
      <div><dt className="text-pbk-muted">Emails queued / submitted</dt><dd className="font-semibold">{queued} / {submitted}</dd></div>
      <div><dt className="text-pbk-muted">Deliveries confirmed / delivery failures</dt><dd className="font-semibold">{delivered} / {failures}</dd></div>
      <div><dt className="text-pbk-muted">Submission failures / unconfirmed</dt><dd className="font-semibold">{submissionFailures} / {unconfirmed}</dd></div>
    </dl>
    <div className="flex flex-wrap items-start gap-3">
      <SentEditLink message={message} />
      <SentDeleteForm message={message} />
      {!message.archived_at && required.length > acknowledged && <MessagingForm action={remindMessageRecipients}>
        <input type="hidden" name="target" value={message.id} />
        {emailAvailable && message.notify_by_email && <label className="flex items-center gap-2 text-sm">
          <input name="reminder_email" type="checkbox" />Also email opted-in recipients
        </label>}
        <button type="submit" className={submitClass}>Remind Pending Recipients</button>
      </MessagingForm>}
      {emailAvailable && submitted > delivered + failures && <MessagingForm action={updateProviderStatuses}>
        <input type="hidden" name="target" value={message.id} />
        <button type="submit" className={secondaryClass}>Refresh Email Statuses</button>
      </MessagingForm>}
      <MessagingForm action={updateSentArchive}>
        <input type="hidden" name="target" value={message.id} />
        <input type="hidden" name="archive" value={message.archived_at ? "restore" : "archive"} />
        <button type="submit" className={secondaryClass}>{message.archived_at ? "Restore Sent Message" : "Archive Sent Message"}</button>
      </MessagingForm>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Recipient status and timestamps</caption>
        <thead className="text-pbk-muted"><tr>
          {["Employee", "Read", "Acknowledged", "Reminded", "Inbox archive", "Email"].map(label => <th key={label} scope="col" className="p-2">{label}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-pbk-line">
          {recipients.map(recipient => <tr key={recipient.employee_id} className="align-top">
            <th scope="row" className="p-2 font-semibold">{recipient.employee_name}</th>
            <td className="p-2">{recipient.read_at ? formatTime(recipient.read_at) : "Unread"}</td>
            <td className="p-2">{requiresAcknowledgment(recipient) ? (recipient.acknowledged_at ? formatTime(recipient.acknowledged_at) : "Pending") : "Not required"}</td>
            <td className="p-2">{formatTime(recipient.reminded_at)}</td>
            <td className="p-2">{formatTime(recipient.archived_at)}</td>
            <td className="p-2">{recipient.email.length
              ? <ul className="space-y-2">{recipient.email.map(delivery => <DeliveryDetail key={delivery.id} delivery={delivery} />)}</ul>
              : "No email queued"}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </article>;
}
