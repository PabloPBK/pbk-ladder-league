"use client";

import { startTransition, useActionState, useEffect, type ReactNode } from "react";
import { notifyStaffUnreadChanged } from "@/components/auth/useStaffUnread";
import { type MessageActionResult } from "@/lib/data/staff-messaging";
import { updateMessageReceipt } from "./message-actions";

type MessagingAction = (state: MessageActionResult, form: FormData) => Promise<MessageActionResult>;

export function MessagingForm({ action, children, confirm }: {
  action: MessagingAction; children: ReactNode; confirm?: string;
}) {
  const [result, submit, pending] = useActionState(action, {});
  return <form action={submit} onSubmit={event => {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(event.currentTarget, submitter);
    startTransition(() => submit(data));
  }} className="space-y-2">
    <fieldset disabled={pending} className="space-y-3" aria-busy={pending}>{children}</fieldset>
    {pending && <p role="status" className="text-sm text-pbk-muted">Saving…</p>}
    {result.error && <p role="alert" className="text-sm text-red-300">{result.error}</p>}
    {result.message && <p role="status" className="text-sm text-emerald-300">{result.message}</p>}
  </form>;
}

export function MarkMessageOpened({ id }: { id: string }) {
  useEffect(() => {
    const form = new FormData();
    form.set("target", id);
    form.set("operation", "open");
    void updateMessageReceipt({}, form).then(() => notifyStaffUnreadChanged()).catch(() => {});
  }, [id]);
  return null;
}
