import Link from "next/link";
import { optionalCommunicationUrl } from "@/lib/data/staff-communications";
import { boardUrgencyLevels, type BoardUrgency } from "@/lib/data/staff-message-station";
import { messagePageSize, staffMessageUrl, type StaffInboxMessage } from "@/lib/data/staff-messaging";
import { MarkMessageOpened, MessagingForm } from "./MessagingForm";
import { respondToMessage, updateMessageReceipt } from "./message-actions";
import { formatTime, panelClass, priorityClass, secondaryClass, submitClass } from "./messaging-styles";

export function PriorityLabel({ priority }: { priority: BoardUrgency }) {
  const label = boardUrgencyLevels.find(level => level.id === priority)?.label ?? "Normal";
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${priorityClass[priority] ?? priorityClass.normal}`}>{label}</span>;
}

export function MessageBody({ body, url }: { body: string | null; url: string | null }) {
  let safeUrl: string | null = null;
  try { safeUrl = optionalCommunicationUrl(url); } catch { /* Hide unusable links from old records. */ }
  return <>
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed sm:text-base">{body}</p>
    {safeUrl && <a href={safeUrl} target="_blank" rel="noopener noreferrer" className="inline-flex break-all text-sm font-semibold text-pbk-blue-light underline">
      Open message link
    </a>}
  </>;
}

export function MessagePagination({ tab, page, count }: { tab: string; page: number; count: number }) {
  if (!page && count < messagePageSize) return null;
  return <nav aria-label="Message pages" className="flex flex-wrap gap-2">
    {page > 0 && <Link href={staffMessageUrl({ tab, page: page - 1 })} className={secondaryClass}>Previous page</Link>}
    {count === messagePageSize && <Link href={staffMessageUrl({ tab, page: page + 1 })} className={secondaryClass}>Next page</Link>}
  </nav>;
}

export function InboxWorkspace({ messages, selected, archived, page, requested }: {
  messages: StaffInboxMessage[]; selected: StaffInboxMessage | null; archived: boolean; page: number; requested: boolean;
}) {
  const tab = archived ? "archive" : "inbox";
  return <div className="space-y-4">
    <section className={panelClass} aria-labelledby="personal-inbox">
      <h2 id="personal-inbox" className="text-xl font-bold">{archived ? "Archived Inbox Messages" : "Inbox"}</h2>
      {!messages.length && <p className="text-sm text-pbk-muted">{archived ? "Your archive is empty." : "You have no messages."}</p>}
      {messages.length > 0 && <ul className="divide-y divide-pbk-line">
        {messages.map(message => <li key={message.message_id}>
          <Link prefetch={false} href={staffMessageUrl({ tab, message: message.message_id, page })}
            aria-current={selected?.message_id === message.message_id ? "true" : undefined}
            className="flex flex-wrap items-center gap-2 py-3 hover:text-pbk-gold">
            <span className={`min-w-0 flex-1 break-words ${message.unread ? "font-bold" : ""}`}>{message.subject}</span>
            {message.response_options.length === 3 && message.response_choice == null && !message.response_closed && <span className="text-xs font-bold text-pbk-gold">Response needed</span>}
            {message.unread && <span className="text-xs font-bold text-pbk-gold">Unread</span>}
            <PriorityLabel priority={message.priority} />
            <span className="basis-full text-xs text-pbk-muted">{message.sender_name} · {formatTime(message.sent_at)}</span>
          </Link>
        </li>)}
      </ul>}
      <MessagePagination tab={tab} page={page} count={messages.length} />
    </section>
    {requested && !selected && <p role="status" className={panelClass}>This message is unavailable.</p>}
    {selected && <article className={panelClass} aria-labelledby="open-staff-message">
      {selected.unread && <MarkMessageOpened key={selected.message_id} id={selected.message_id} />}
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="open-staff-message" className="min-w-0 break-words text-xl font-bold">{selected.subject}</h2>
        <PriorityLabel priority={selected.priority} />
      </div>
      <p className="text-sm text-pbk-muted">{selected.sender_name} · {formatTime(selected.sent_at)}</p>
      {selected.reminded_at && !selected.acknowledged_at &&
        <p className="text-sm font-semibold text-pbk-gold">Acknowledgment reminder · {formatTime(selected.reminded_at)}</p>}
      <MessageBody body={selected.body} url={selected.url} />
      {selected.response_options.length === 3 && <section className="space-y-2 rounded-lg border border-pbk-line p-3">
        <h3 className="font-semibold">Your response</h3>
        {selected.response_closed ? <p className="text-sm text-pbk-muted">Responses are closed.{selected.response_choice != null ? " Your response: " + selected.response_options[selected.response_choice - 1] : ""}</p>
          : <MessagingForm action={respondToMessage}>
            <input type="hidden" name="target" value={selected.message_id} />
            <div className="flex flex-wrap gap-2">{selected.response_options.map((option, index) =>
              <button key={index} type="submit" name="choice" value={index + 1} aria-pressed={selected.response_choice === index + 1}
                className={selected.response_choice === index + 1 ? submitClass : secondaryClass}>{option}{selected.response_choice === index + 1 ? " ✓" : ""}</button>
            )}</div>
            {selected.response_choice != null && <p className="text-sm text-emerald-300">Saved: {selected.response_options[selected.response_choice - 1]}. You can change your response.</p>}
          </MessagingForm>}
      </section>}
      <div className="flex flex-wrap gap-3">
        {selected.requires_acknowledgment && (selected.acknowledged_at
          ? <p className="text-sm text-emerald-300">Acknowledged {formatTime(selected.acknowledged_at)}</p>
          : <MessagingForm action={updateMessageReceipt}>
              <input type="hidden" name="target" value={selected.message_id} />
              <input type="hidden" name="operation" value="acknowledge" />
              <button type="submit" className={submitClass}>Acknowledge</button>
            </MessagingForm>)}
        <MessagingForm action={updateMessageReceipt}>
          <input type="hidden" name="target" value={selected.message_id} />
          <input type="hidden" name="operation" value={selected.archived_at ? "restore" : "archive"} />
          <button type="submit" className={secondaryClass}>{selected.archived_at ? "Restore to Inbox" : "Archive Message"}</button>
        </MessagingForm>
      </div>
    </article>}
  </div>;
}
