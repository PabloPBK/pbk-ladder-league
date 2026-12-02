"use client";

import { useActionState, useState, type FormEvent } from "react";
import { EMAIL_TYPES, personalizeEmail, type EmailCopy, type EmailType } from "@/lib/data/pb101-email";
import { saveTemplateAction } from "./actions";

const input = "w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-white";
const button = "rounded-lg bg-yellow-400 px-4 py-2 font-bold text-slate-950 hover:bg-yellow-300 disabled:opacity-50";

export function TemplateEditor({ type, copy }: { type: EmailType; copy: EmailCopy }) {
  const [draft, setDraft] = useState(copy);
  const [firstName, setFirstName] = useState("Alex");
  const [trialEndDate, setTrialEndDate] = useState("2026-12-31");
  const [message, action, pending] = useActionState(saveTemplateAction, null);
  const preview = personalizeEmail(draft, firstName, trialEndDate);
  return (
    <details className="rounded-lg border border-slate-700 bg-slate-950/50 p-4">
      <summary className="cursor-pointer font-semibold text-white">{EMAIL_TYPES.find((entry) => entry.type === type)?.label}</summary>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <form action={action} className="space-y-3">
          <input type="hidden" name="type" value={type} />
          <label className="block text-sm">Subject
            <input className={input} name="subject" value={draft.subject} maxLength={180} required
              onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
          </label>
          <label className="block text-sm">Message
            <textarea className={input} rows={12} name="body" value={draft.body} maxLength={20_000} required
              onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
          </label>
          <button className={button} disabled={pending}>{pending ? "Saving…" : "Save template"}</button>
          {message && <p role="status" className={message === "Template saved." ? "text-green-300" : "text-red-300"}>{message}</p>}
        </form>
        <div className="min-w-0 space-y-3 rounded-lg border border-slate-700 bg-slate-950 p-4">
          <h4 className="font-semibold text-yellow-300">Personalized preview</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Sample first name<input className={input} value={firstName}
              onChange={(event) => setFirstName(event.target.value)} /></label>
            <label className="text-sm">Sample trial end date<input className={input} type="date" value={trialEndDate}
              onChange={(event) => setTrialEndDate(event.target.value)} /></label>
          </div>
          <p className="break-words font-semibold text-white">{preview.subject}</p>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{preview.body}</p>
        </div>
      </div>
    </details>
  );
}

export function TestEmailForm({ staffEmail }: { staffEmail: string }) {
  const [result, setResult] = useState<{ message: string; success: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setResult(null);
    try {
      const response = await fetch("/api/pb101/email/test", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), type: form.get("type"), confirmed: form.get("confirm") === "yes" }),
      });
      const data = await response.json();
      setResult(response.ok
        ? { success: true, message: data.warning ?? `Gmail accepted the test. Message ID ${data.messageId}. Check the recipient’s inbox.` }
        : { success: false, message: data.error ?? "Unable to send the test email." });
    } catch {
      setResult({ success: false, message: "The result could not be confirmed. Check the inbox before trying again." });
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">Staff test recipient
          <input type="email" className={input} name="email" defaultValue={staffEmail} required />
        </label>
        <label className="text-sm">Saved template
          <select className={input} name="type">
            {EMAIL_TYPES.map(({ type, label }) => <option key={type} value={type}>{label}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 accent-yellow-400" name="confirm" value="yes" required />
        Send one test to this staff inbox.
      </label>
      <button className={button} disabled={pending}>{pending ? "Sending…" : "Send test email"}</button>
      {result && <p role="status" className={result.success ? "text-green-300" : "text-red-300"}>{result.message}</p>}
    </form>
  );
}
