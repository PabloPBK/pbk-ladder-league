import Link from "next/link";
import { redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { communicationsPath, isEmployeeId } from "@/lib/data/staff-communications";
import { messagePageSize, staffMessageUrl } from "@/lib/data/staff-messaging";
import { isFrontDesk } from "@/lib/data/operations-role";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { loadCommunicationsDirectory } from "@/lib/server/communications-directory";
import { readStaffAccessContext, requireStaffUser } from "@/lib/server/require-auth";
import { readManagedMessage, readMessageReport, readStaffAudience, readStaffInbox, readStaffUnread } from "@/lib/server/staff-messaging";
import { staffEmailAvailable } from "@/lib/server/staff-messaging-email";
import { EmployeeDirectory } from "./EmployeeDirectory";
import { InboxWorkspace } from "./InboxWorkspace";
import { DraftEditor, DraftPreview, ManagedMessageList, SentReport } from "./ManagerWorkspace";
import { panelClass } from "./messaging-styles";

export const dynamic = "force-dynamic";

const tabs = [
  { id: "inbox", label: "Inbox" },
  { id: "sent", label: "Sent Messages", management: true },
  { id: "drafts", label: "Drafts", management: true },
  { id: "acknowledgments", label: "Acknowledgment Reports", management: true },
  { id: "archive", label: "Archive" },
  { id: "directory", label: "Employee Directory", management: true },
] as const;
type Tab = typeof tabs[number]["id"];

function Unavailable({ children }: { children: string }) {
  return <p role="status" className={panelClass}>{children}</p>;
}

async function StaffMessagingContent({ actor, tab, params, page, canManage }: {
  actor: string; tab: Tab; params: { [key: string]: string | string[] | undefined }; page: number; canManage: boolean;
}) {
  const messageId = isEmployeeId(params.message) ? params.message : null;
  const emailAvailable = staffEmailAvailable();

  if (tab === "directory") {
    const directory = await loadCommunicationsDirectory();
    return <EmployeeDirectory {...directory} invitationsEnabled={staffLifecycleEnabled()} />;
  }
  if (tab === "inbox" || tab === "archive") {
    const archived = tab === "archive";
    const [messages, personal] = await Promise.all([
      readStaffInbox(actor, archived, null, page * messagePageSize),
      messageId ? readStaffInbox(actor, archived, messageId, 0) : Promise.resolve([]),
    ]);
    // The Archive tab may display either an individual's archived inbox item or a manager's sent record.
    const report = canManage && archived && isEmployeeId(params.report) ? await readManagedMessage(params.report, "sent") : null;
    const archivedReport = report?.archived_at ? report : null;
    return <div className="space-y-4">
      <InboxWorkspace messages={messages} selected={personal[0] ?? null}
        requested={!!params.message} archived={archived} page={page} />
      {archived && canManage && <ManagedMessageList kind="archived" page={page} />}
      {archivedReport && <SentReport message={archivedReport} recipients={await readMessageReport(archivedReport.id)} emailAvailable={emailAvailable} />}
    </div>;
  }
  if (tab === "drafts") {
    const previewId = isEmployeeId(params.preview) ? params.preview : null;
    const editId = isEmployeeId(params.edit) ? params.edit : null;
    if (previewId) {
      const [draft, recipients] = await Promise.all([readManagedMessage(previewId, "draft"), readStaffAudience(actor, previewId)]);
      return draft ? <DraftPreview draft={draft} recipients={recipients} emailAvailable={emailAvailable} /> : <Unavailable>This draft is unavailable.</Unavailable>;
    }
    if (editId || params.edit === "new") {
      const [draft, audience] = await Promise.all([editId ? readManagedMessage(editId, "draft") : Promise.resolve(null), readStaffAudience(actor, null)]);
      return editId && !draft ? <Unavailable>This draft is unavailable.</Unavailable>
        : <DraftEditor draft={draft ?? undefined} audience={audience} emailAvailable={emailAvailable} />;
    }
    return <ManagedMessageList kind="drafts" page={page} />;
  }

  const report = messageId ? await readManagedMessage(messageId, "sent") : null;
  return <>
    <ManagedMessageList kind={tab} page={page} />
    {report ? <SentReport message={report} recipients={await readMessageReport(report.id)} emailAvailable={emailAvailable} />
      : params.message && <Unavailable>This sent message is unavailable.</Unavailable>}
  </>;
}

export default async function StaffCommunicationsPage({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  let user;
  try {
    user = await requireStaffUser();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") {
      const params = await searchParams;
      const next = staffMessageUrl({ message: isEmployeeId(params.message) ? params.message : undefined });
      redirect("/login?next=" + encodeURIComponent(next));
    }
    redirect("/");
  }

  const [access, unread, params] = await Promise.all([
    readStaffAccessContext().catch(() => null),
    readStaffUnread(user.id).catch(() => null),
    searchParams,
  ]);
  const canManage = !!(access?.owner && access.staff && !access.suspended && !isFrontDesk(user));
  const visibleTabs = tabs.filter(tab => !("management" in tab) || canManage);
  const tab = visibleTabs.find(item => item.id === params.tab)?.id ?? "inbox";
  const requestedPage = typeof params.page === "string" && /^\d+$/.test(params.page) ? Number(params.page) : 0;
  const page = Math.min(1000, requestedPage);

  let content;
  if (!unread) {
    content = <Unavailable>Staff Communications is temporarily unavailable.</Unavailable>;
  } else if (!unread.available) {
    content = <Unavailable>Sign in with your individual staff account to use Staff Communications.</Unavailable>;
  } else {
    try {
      content = await StaffMessagingContent({ actor: user.id, tab, params, page, canManage });
    } catch {
      content = <Unavailable>This section is temporarily unavailable.</Unavailable>;
    }
  }

  return <AppLayout title="Staff Communications" description="Messages and acknowledgments for Pickleball Kingdom Northwest">
    <div className="mx-auto max-w-5xl space-y-4">
      {unread?.available && <nav aria-label="Staff Communications sections" className="flex flex-wrap gap-2">
        {visibleTabs.map(item => <Link key={item.id} href={item.id === "inbox" ? communicationsPath : staffMessageUrl({ tab: item.id })}
          aria-current={tab === item.id ? "page" : undefined} prefetch={false}
          className={`rounded-lg border px-3 py-2 text-sm font-semibold ${tab === item.id ? "border-pbk-gold bg-pbk-gold text-pbk-ink" : "border-pbk-line hover:border-pbk-gold"}`}>
          {item.label}
          {item.id === "inbox" && unread.count > 0 ? ` (${unread.count})` : ""}
        </Link>)}
      </nav>}
      {content}
    </div>
  </AppLayout>;
}
