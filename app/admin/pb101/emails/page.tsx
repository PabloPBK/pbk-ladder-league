import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { defaultEmailCopy, getPB101EmailOverview, isFresh } from "@/lib/server/pb101-email-admin";
import { EMAIL_TYPES, isEmailType, PACIFIC_ZONE, type EmailCopy } from "@/lib/data/pb101-email";
import { PB101_SENDER_EMAIL } from "@/lib/server/pb101-gmail";
import { checkGmailAction, changeAutomationAction, changeQueueAction } from "./actions";
import { TemplateEditor, TestEmailForm } from "./EmailForms";

export const dynamic = "force-dynamic";

const PATH = "/admin/pb101/emails";
const STATUSES = ["pending", "processing", "sent", "failed", "cancelled"];
const HISTORY_STATUSES = ["sent", "failed", "cancelled"];
const pageSize = 40;
const panel = "space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-5";
const input = "block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-white";
const primary = "rounded-lg bg-yellow-400 px-4 py-2 font-bold text-slate-950 hover:bg-yellow-300";
const secondary = "inline-block rounded-lg border border-slate-500 px-4 py-2 font-semibold text-white hover:bg-slate-800";
const notices: Record<string, string> = {
  "gmail-checked": "Google verified the authorized Gmail account.",
  "gmail-error": "The Gmail connection check failed. Review the connection status below.",
  "enabled": "Sending is enabled for newly scheduled guest emails.",
  "disabled": "Automated sending is disabled.",
  "production-only": "Use the production dashboard to change live sending.",
  "approval-required": "Confirm approval before enabling live sending.",
  "enable-blocked": "Enabling requires a recent successful cron run, verified Gmail, and an accepted test on the current Gmail connection.",
  "cancelled": "The pending email was cancelled.",
  "queued": "The failed email is eligible for another scheduled attempt.",
  "queue-changed": "This email is no longer eligible for that action. Refresh the queue.",
  "action-error": "The change could not be saved.",
};

type EmailRow = {
  id: string;
  guest_name: string;
  recipient_email: string;
  email_type: string;
  subject: string | null;
  scheduled_at: string;
  status: string;
  sent_at: string | null;
  activity_at: string | null;
  error_message: string | null;
  retry_eligible: boolean;
  held: boolean;
};

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: PACIFIC_ZONE, dateStyle: "medium", timeStyle: "short",
});

function dateTime(value?: string | null) {
  return value ? dateFormatter.format(new Date(value)) : "—";
}

function dateFilter(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value && !value.startsWith("0000")
    ? value : "";
}

export default async function PB101EmailsPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStaffUser();
  const params = await searchParams;
  const value = (name: string) => typeof params[name] === "string" ? params[name] : undefined;
  const history = value("view") === "history";
  const search = (value("q") ?? "").trim().slice(0, 160);
  const rawType = value("type") ?? "";
  const type = isEmailType(rawType) ? rawType : "";
  const statuses = history ? HISTORY_STATUSES : STATUSES;
  const rawStatus = value("status") ?? "";
  const status = statuses.includes(rawStatus) ? rawStatus : "";
  const from = dateFilter(value("from"));
  const to = dateFilter(value("to"));
  const requestedPage = Number(value("page"));
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage < 100_000 ? requestedPage : 1;

  const [overview, queue, templates] = await Promise.all([
    getPB101EmailOverview().catch(() => null),
    supabaseAdmin.rpc("pb101_email_list", {
      p_history: history, p_search: search || null, p_type: type || null, p_status: status || null,
      p_from: from || null, p_to: to || null, p_offset: (page - 1) * pageSize,
    }),
    supabaseAdmin.from("pb101_email_templates").select("email_type,subject,body"),
  ]);

  const filters = new URLSearchParams({ view: history ? "history" : "queue" });
  for (const [key, filterValue] of Object.entries({ q: search, type, status, from, to })) {
    if (filterValue) filters.set(key, filterValue);
  }
  const pageHref = (number: number) => {
    const query = new URLSearchParams(filters);
    query.set("page", String(number));
    return `${PATH}?${query}#queue`;
  };

  const rows = (queue.data ?? []) as EmailRow[];
  const savedCopies = new Map<string, EmailCopy>((templates.data ?? []).map((template) => [template.email_type, template]));
  const state = overview?.state;
  const nextCron = overview?.nextCron;
  const canEnable = Boolean(process.env.VERCEL_ENV === "production" && process.env.CRON_SECRET
    && overview?.connected && state && !state.worker_error && isFresh(state.last_successful_run_at, 35)
    && isFresh(state.last_test_at, 24 * 60));
  const noticeKey = value("notice");
  const notice = noticeKey && Object.hasOwn(notices, noticeKey) ? notices[noticeKey] : null;

  return (
    <AppLayout title="PB101+ Automated Guest Emails" description="Manage the guest email queue, templates, and Gmail connection.">
      <div className="mx-auto max-w-7xl space-y-6 text-slate-200">
        <Link href="/admin/pb101" className="inline-block font-semibold text-yellow-300 hover:underline">← PB101+ Guest Journey</Link>
        {notice && <p role="status" className="rounded-lg border border-yellow-700 bg-slate-900 p-4">{notice}</p>}
        {value("google") && <p role="status" className="rounded-lg border border-slate-700 bg-slate-900 p-4">
          {value("google") === "connected" ? "Google authorization saved. Run Check Gmail to verify the connection." : "Google authorization did not complete. Reconnect Gmail and try again."}
        </p>}

        <section className={panel}>
          <h2 className="text-xl font-bold text-white">Automation status</h2>
          {overview ? <>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div><dt>Automated sending</dt><dd className={state?.enabled_at ? "font-bold text-white" : "font-bold text-yellow-300"}>{state?.enabled_at ? "Enabled" : "Disabled"}</dd></div>
              <div><dt>Gmail</dt><dd className={overview.connected ? "font-bold text-green-300" : "font-bold text-yellow-300"}>
                {overview.connected ? "Connected and verified" : overview.configured ? "Connection needs verification" : "Disconnected"}
              </dd>{overview.sender && <dd className="break-all text-sm text-slate-300">{overview.sender}</dd>}</div>
              <div><dt>Last successful worker run (PT)</dt><dd className="font-semibold text-white">{dateTime(state?.last_successful_run_at)}</dd></div>
              <div><dt>Last successful guest email (PT)</dt><dd className="font-semibold text-white">{dateTime(overview.counts.last_sent_at)}</dd></div>
              <div><dt>Next scheduled worker run (PT)</dt><dd className="font-semibold text-white">{nextCron ? dateTime(nextCron) : "Awaiting a recent cron run"}</dd></div>
              <div><dt>Last accepted staff test (PT)</dt><dd className="font-semibold text-white">{dateTime(state?.last_test_at)}</dd></div>
            </dl>
            {(state?.gmail_error || state?.worker_error || (process.env.VERCEL_ENV === "production" && !process.env.CRON_SECRET)) &&
              <ul role="alert" className="space-y-1 rounded-lg border border-red-800 bg-red-950/40 p-3 text-sm text-red-200">
                {state?.gmail_error && <li>{state.gmail_error}</li>}
                {state?.worker_error && state.worker_error !== state.gmail_error && <li>{state.worker_error}</li>}
                {process.env.VERCEL_ENV === "production" && !process.env.CRON_SECRET && <li>Cron authentication is missing.</li>}
              </ul>}
            <div className="flex flex-wrap items-start gap-3">
              <form action={checkGmailAction}><button className={secondary}>Check Gmail</button></form>
              <Link href="https://leagues.zz2pickleball.com/api/pb101/google/connect" className={secondary}>
                {overview.configured ? "Reconnect Gmail" : "Connect Gmail"}
              </Link>
            </div>
            {process.env.VERCEL_ENV === "production" && <form action={changeAutomationAction} className="space-y-3 rounded-lg border border-slate-700 p-4">
              <input type="hidden" name="mode" value={state?.enabled_at ? "disable" : "enable"} />
              {!state?.enabled_at && <>
                <p className="text-sm">Once approved, only emails newly scheduled after activation can send.</p>
                {!canEnable && <p className="text-sm text-yellow-300">A recent successful cron run, verified Gmail, and an accepted staff test are required.</p>}
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1 accent-yellow-400" name="confirm" value="yes" required disabled={!canEnable} />
                  I approve live PB101+ guest emails after confirming staff test delivery.
                </label>
              </>}
              <button disabled={!state?.enabled_at && !canEnable} className={`${primary} disabled:opacity-50`}>
                {state?.enabled_at ? "Disable live sending" : "Enable live sending"}
              </button>
            </form>}
          </> : <p role="alert" className="text-red-300">Email automation status is unavailable.</p>}
        </section>

        <section className={panel}>
          <h2 className="text-xl font-bold text-white">Email counts</h2>
          {overview && <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {(["pending", "due", "overdue", "sent", "failed", "cancelled"] as const).map((key) =>
                <div key={key} className="rounded-lg bg-slate-950 p-3">
                  <dt className="capitalize text-sm">{key}</dt>
                  <dd className="mt-1 text-2xl font-bold text-white">{overview.counts[key]}</dd>
                </div>)}
            </dl>
            <p className="text-sm text-slate-300">Due counts today’s pending emails whose scheduled time has arrived. Overdue counts pending emails from earlier Pacific dates. {overview.counts.held} pending on hold. {overview.counts.processing} processing.</p>
          </>}
        </section>

        <section className={panel} id="queue">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-white">{history ? "Email history" : "Scheduled email queue"}</h2>
            <nav aria-label="Email views" className="flex gap-2">
              <Link aria-current={history ? undefined : "page"} className={history ? secondary : primary} href={`${PATH}#queue`}>Queue</Link>
              <Link aria-current={history ? "page" : undefined} className={history ? primary : secondary} href={`${PATH}?view=history#queue`}>History</Link>
            </nav>
          </div>
          <form method="get" action={`${PATH}#queue`} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <input type="hidden" name="view" value={history ? "history" : "queue"} />
            <label className="text-sm">Guest or email<input className={input} name="q" defaultValue={search} maxLength={160} /></label>
            <label className="text-sm">Email type<select className={input} name="type" defaultValue={type}>
              <option value="">All types</option>{EMAIL_TYPES.map((entry) => <option key={entry.type} value={entry.type}>{entry.label}</option>)}
            </select></label>
            <label className="text-sm">Status<select className={input} name="status" defaultValue={status}>
              <option value="">All statuses</option>{statuses.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select></label>
            <label className="text-sm">From date (PT)<input className={input} type="date" name="from" defaultValue={from} /></label>
            <label className="text-sm">Through date (PT)<input className={input} type="date" name="to" defaultValue={to} /></label>
            <button className={secondary}>Apply filters</button>
          </form>
          {queue.error ? <p role="alert" className="text-red-300">Unable to load the email records.</p> :
            rows.length === 0 ? <p className="text-sm">No records match these filters.</p> :
            <div className="overflow-x-auto">
              <table className="w-full min-w-[56rem] text-left text-sm">
                <thead className="border-b border-slate-700 text-slate-300"><tr>
                  {(history
                    ? ["Guest", "Recipient", "Type", "Subject", "Scheduled (PT)", "Status", "Sent (PT)", "Activity (PT)", "Details", "Action"]
                    : ["Guest", "Recipient", "Type", "Subject", "Scheduled (PT)", "Status", "Sent (PT)", "Details", "Action"])
                    .map((label) => <th className="px-2 py-3" scope="col" key={label}>{label}</th>)}
                </tr></thead>
                <tbody>
                  {rows.slice(0, pageSize).map((row) => {
                    const emailType = EMAIL_TYPES.find((entry) => entry.type === row.email_type);
                    const fallback = emailType && (savedCopies.get(emailType.type) ?? defaultEmailCopy(emailType.type));
                    const subject = row.subject ?? (fallback && !history ? fallback.subject : "—");
                    const canCancel = row.status === "pending";
                    return <tr key={row.id} className="border-b border-slate-800 align-top">
                      <td className="px-2 py-3 font-medium text-white">{row.guest_name}</td>
                      <td className="break-all px-2 py-3">{row.recipient_email}</td>
                      <td className="px-2 py-3">{emailType?.label ?? row.email_type}</td>
                      <td className="min-w-40 px-2 py-3">{subject}</td>
                      <td className="px-2 py-3">{dateTime(row.scheduled_at)}</td>
                      <td className="px-2 py-3 capitalize">{row.status}{row.held && <span className="block text-xs normal-case text-yellow-300">On hold</span>}</td>
                      <td className="px-2 py-3">{dateTime(row.sent_at)}</td>
                      {history && <td className="px-2 py-3">{dateTime(row.activity_at)}</td>}
                      <td className="px-2 py-3">{row.error_message ?? "—"}</td>
                      <td className="px-2 py-3">{(canCancel || row.retry_eligible) && <form action={changeQueueAction}>
                        <input type="hidden" name="id" value={row.id} /><input type="hidden" name="mode" value={canCancel ? "cancel" : "retry"} />
                        <button className="rounded border border-slate-600 px-2 py-1 font-semibold text-yellow-300 hover:bg-slate-800">
                          {canCancel ? "Cancel" : "Retry"}
                        </button>
                      </form>}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>}
          {(page > 1 || rows.length > pageSize) && <nav aria-label="Email results pages" className="flex items-center gap-3">
            {page > 1 && <Link className={secondary} href={pageHref(page - 1)}>Previous</Link>}
            <span>Page {page}</span>
            {rows.length > pageSize && <Link className={secondary} href={pageHref(page + 1)}>Next</Link>}
          </nav>}
        </section>

        <section className={panel}>
          <h2 className="text-xl font-bold text-white">Email templates</h2>
          <p className="text-sm">Use <code>{"{{firstName}}"}</code> and <code>{"{{trialEndDate}}"}</code> to personalize the message.</p>
          {templates.error ? <p role="alert" className="text-red-300">Unable to load the email templates.</p> :
            EMAIL_TYPES.map(({ type }) => <TemplateEditor key={type} type={type} copy={savedCopies.get(type) ?? defaultEmailCopy(type)} />)}
        </section>

        <section className={panel}>
          <h2 className="text-xl font-bold text-white">Staff test email</h2>
          <p className="text-sm">Send one saved template to your staff sign-in address or an approved club mailbox. The subject is marked as a test.</p>
          <TestEmailForm staffEmail={PB101_SENDER_EMAIL} />
        </section>
      </div>
    </AppLayout>
  );
}
