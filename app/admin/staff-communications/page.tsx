import Link from "next/link";
import { redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { communicationsPath, isEmployeeId } from "@/lib/data/staff-communications";
import { messagePageSize, newStaffMessageUrl, resolveMessageAudience, staffMessageUrl } from "@/lib/data/staff-messaging";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { loadCommunicationsDirectory } from "@/lib/server/communications-directory";
import { requireStaffUser } from "@/lib/server/require-auth";
import { readBoardAcknowledgments, readStationBroadcasts, readStationHome, readStationPin, stationAnnouncements } from "@/lib/server/staff-message-station";
import { readManagedMessage, readMessageReport, readMessagingAccess, readStaffAudience, readStaffInbox, readStaffUnread } from "@/lib/server/staff-messaging";
import { staffEmailAvailable } from "@/lib/server/staff-messaging-email";
import { EmployeeDirectory } from "./EmployeeDirectory";
import { BoardAcknowledgmentAlert } from "./BoardAcknowledgmentAlert";
import { InboxWorkspace } from "./InboxWorkspace";
import { DraftEditor, DraftPreview, ManagedMessageList, SentMessage, SentMessageEditor, SentReport } from "./ManagerWorkspace";
import { panelClass, submitClass } from "./messaging-styles";
import { MessageStation } from "./MessageStation";
import { EmployeeBoard, StationPinSettings } from "./StationSettings";

export const dynamic = "force-dynamic";

const tabs = [
  { id: "inbox", label: "Inbox" },
  { id: "board", label: "Employee Board" },
  { id: "sent", label: "Sent Messages", access: "sender" },
  { id: "drafts", label: "Drafts", access: "sender" },
  { id: "acknowledgments", label: "Acknowledgment Reports", access: "owner" },
  { id: "archive", label: "Archive" },
  { id: "directory", label: "Employee Directory", access: "owner" },
] as const;
type Tab = typeof tabs[number]["id"];

function Unavailable({ children }: { children: string }) {
  return <p role="status" className={panelClass}>{children}</p>;
}

async function StaffMessagingContent({ actor, tab, params, page, canManage, canSend }: {
  actor: string; tab: Tab; params: { [key: string]: string | string[] | undefined }; page: number; canManage: boolean; canSend: boolean;
}) {
  const messageId = isEmployeeId(params.message) ? params.message : null;
  const emailAvailable = staffEmailAvailable();
  const author = canManage ? null : actor;

  if (tab === "board") {
    const [announcements, alert, audience] = await Promise.all([
      stationAnnouncements(actor),
      readBoardAcknowledgments(actor).catch(() => null),
      canSend ? readStaffAudience(actor).catch(() => null) : null,
    ]);
    return <div className="grid items-start gap-4 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <EmployeeBoard announcements={announcements} audience={audience} emailAvailable={emailAvailable} />
      <BoardAcknowledgmentAlert alert={alert} />
    </div>;
  }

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
    const report = canManage && archived && isEmployeeId(params.report) ? await readManagedMessage(params.report, "sent", null) : null;
    const archivedReport = report?.archived_at ? report : null;
    return <div className="space-y-4">
      <InboxWorkspace messages={messages} selected={personal[0] ?? null}
        requested={!!params.message} archived={archived} page={page} />
      {archived && canManage && <ManagedMessageList kind="archived" page={page} author={null} />}
      {archivedReport && <SentReport message={archivedReport} recipients={await readMessageReport(archivedReport.id)} emailAvailable={emailAvailable} />}
    </div>;
  }
  if (tab === "drafts") {
    const previewId = isEmployeeId(params.preview) ? params.preview : null;
    const editId = isEmployeeId(params.edit) ? params.edit : null;
    if (previewId) {
      const [draft, audience] = await Promise.all([readManagedMessage(previewId, "draft", author), readStaffAudience(actor)]);
      return draft ? <DraftPreview draft={draft} recipients={resolveMessageAudience(audience, draft)} emailAvailable={emailAvailable} />
        : <Unavailable>This draft is unavailable.</Unavailable>;
    }
    if (editId || params.edit === "new") {
      const [draft, audience] = await Promise.all([editId ? readManagedMessage(editId, "draft", author) : Promise.resolve(null), readStaffAudience(actor)]);
      return editId && !draft ? <Unavailable>This draft is unavailable.</Unavailable>
        : <DraftEditor draft={draft ?? undefined} audience={audience} emailAvailable={emailAvailable} />;
    }
    return <ManagedMessageList kind="drafts" page={page} author={author} />;
  }

  const message = messageId ? await readManagedMessage(messageId, "sent", author) : null;
  if (tab === "sent" && message && !message.archived_at && params.edit === message.id) {
    return <SentMessageEditor message={message} recipients={await readMessageReport(message.id)} />;
  }
  return <>
    <ManagedMessageList kind={tab} page={page} author={author} />
    {message && canManage && <SentReport message={message} recipients={await readMessageReport(message.id)} emailAvailable={emailAvailable} />}
    {message && !canManage && <SentMessage message={message} recipients={message.response_options.length ? await readMessageReport(message.id) : []} />}
    {!message && params.message && <Unavailable>This sent message is unavailable.</Unavailable>}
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
      const next = staffMessageUrl({ tab: params.tab === "board" ? "board" : undefined,
        message: isEmployeeId(params.message) ? params.message : undefined });
      redirect("/login?next=" + encodeURIComponent(next));
    }
    redirect("/");
  }

  const unread = await readStaffUnread(user.id).catch(() => null);
  if (!unread?.available) {
    const station = await readStationHome(user.id).catch(() => null);
    if (station) {
      const broadcasts = await readStationBroadcasts(user.id).catch(() => null);
      return <AppLayout title="Lynnwood Staff Message Station">
        <MessageStation station={station} broadcasts={broadcasts} />
      </AppLayout>;
    }
  }

  const [access, params] = await Promise.all([
    readMessagingAccess(user.id).catch(() => null),
    searchParams,
  ]);
  const canManage = access === "owner";
  const visibleTabs = tabs.filter(tab => !("access" in tab) || canManage || (tab.access === "sender" && access === "sender"));
  const tab = visibleTabs.find(item => item.id === params.tab)?.id ?? "inbox";
  const requestedPage = typeof params.page === "string" && /^\d+$/.test(params.page) ? Number(params.page) : 0;
  const page = Math.min(1000, requestedPage);
  const stationPin = tab === "inbox" && unread?.available ? await readStationPin(user.id).catch(() => null) : null;

  let content;
  if (!unread) {
    content = <Unavailable>Staff Communications is temporarily unavailable.</Unavailable>;
  } else if (!unread.available) {
    content = <Unavailable>Sign in with your individual staff account to use Staff Communications.</Unavailable>;
  } else {
    try {
      content = await StaffMessagingContent({ actor: user.id, tab, params, page, canManage, canSend: Boolean(access) });
    } catch {
      content = <Unavailable>This section is temporarily unavailable.</Unavailable>;
    }
  }

  return <AppLayout title="Staff Communications" description="Messages and acknowledgments for Pickleball Kingdom Northwest">
    <div className="mx-auto max-w-5xl space-y-4">
      {access && <Link href={newStaffMessageUrl} prefetch={false}
        className={`${submitClass} inline-flex min-h-11 w-full items-center justify-center sm:w-auto`}>+ New Message</Link>}
      {unread?.available && <nav aria-label="Staff Communications sections" className="flex flex-wrap gap-2">
        {visibleTabs.map(item => <Link key={item.id} href={item.id === "inbox" ? communicationsPath : staffMessageUrl({ tab: item.id })}
          aria-current={tab === item.id ? "page" : undefined} prefetch={false}
          className={`rounded-lg border px-3 py-2 text-sm font-semibold ${tab === item.id ? "border-pbk-gold bg-pbk-gold text-pbk-ink" : "border-pbk-line hover:border-pbk-gold"}`}>
          {item.label}
          {item.id === "inbox" && unread.count > 0 ? ` (${unread.count})` : ""}
        </Link>)}
      </nav>}
      {stationPin && <StationPinSettings configured={stationPin.configured} />}
      {content}
    </div>
  </AppLayout>;
}
