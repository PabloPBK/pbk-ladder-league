import Link from "next/link";
import type { BoardAcknowledgmentAlert as BoardAlert } from "@/lib/data/staff-message-station";
import { staffMessageUrl } from "@/lib/data/staff-messaging";
import { panelClass, submitClass } from "./messaging-styles";

export function BoardAcknowledgmentAlert({ alert, station = false }: { alert: BoardAlert | null; station?: boolean }) {
  const count = alert?.count ?? 0;
  return <section aria-labelledby="board-acknowledgments" aria-live="polite"
    className={`${panelClass}${count > 0 ? " border-pbk-gold/60" : ""}`}>
    <h2 id="board-acknowledgments" className={`text-xl font-bold${count > 0 ? " text-pbk-gold" : ""}`}>
      {count > 0 ? "Acknowledgment Required" : "All-Staff Acknowledgments"}
    </h2>
    {count > 0 ? <>
      <p>{count === 1
        ? "A message was sent to all employees and requires acknowledgment."
        : `${count} messages were sent to all employees and require acknowledgment.`}</p>
      {alert?.messageId && <Link prefetch={false} className={`${submitClass} inline-flex min-h-11 items-center`}
        href={staffMessageUrl({ message: alert.messageId })}>Open Message to Acknowledge</Link>}
      {station && <p className="text-sm text-pbk-muted">Select your name below to open your staff inbox.</p>}
    </> : <p className="text-sm text-pbk-muted">{alert ? "No all-staff acknowledgments are pending." : "Acknowledgment status is temporarily unavailable."}</p>}
  </section>;
}
