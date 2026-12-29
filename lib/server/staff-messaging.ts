import "server-only";

import { supabaseAdmin } from "@/lib/supabase-admin";
import { verify } from "@/lib/server/staff-messaging-query";
import {
  messagePageSize, type AudienceEmployee, type StaffEmailDelivery, type StaffInboxMessage,
  type StaffMessage, type StaffMessageRecipient, type StaffUnread,
} from "@/lib/data/staff-messaging";

const messageFields = "id,revision,subject,body,url,priority,response_options,requires_acknowledgment,acknowledgment_mode,acknowledgment_employees,notify_by_email,post_to_lynnwood_board,lynnwood_board_display_days,audience_mode,audience_all,audience_facilities,audience_positions,audience_employees,sender_name,status,updated_at,sent_at,archived_at";

export async function readMessagingAccess(actor: string): Promise<"owner" | "sender" | null> {
  const level = verify(await supabaseAdmin.rpc("staff_communication_sender_access", { actor }));
  return level === "owner" || level === "sender" ? level : null;
}

export async function readStaffUnread(actor: string) {
  const result = await supabaseAdmin.rpc("staff_communication_unread", { actor });
  return verify(result) as StaffUnread;
}

export async function readStaffInbox(actor: string, archived: boolean, target: string | null, pageOffset: number) {
  const result = await supabaseAdmin.rpc("staff_communication_inbox_with_responses", { actor, archived, target, page_offset: pageOffset });
  return (verify(result) ?? []) as StaffInboxMessage[];
}

export async function readStaffAudience(actor: string) {
  return readPages(async (start, end) => {
    const result = await supabaseAdmin.rpc("staff_communication_audience", { actor, target: null }).range(start, end);
    return (verify(result) ?? []) as AudienceEmployee[];
  });
}

export async function listManagedMessages(kind: "drafts" | "sent" | "archived" | "acknowledgments", page: number, author: string | null) {
  let query = supabaseAdmin.from("communication_messages")
    .select("id,revision,subject,priority,response_options,requires_acknowledgment,updated_at,sent_at,archived_at")
    .eq("status", kind === "drafts" ? "draft" : "sent");
  query = kind === "archived" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (kind === "acknowledgments") query = query.eq("requires_acknowledgment", true);
  if (author) query = query.eq("author_id", author);
  return verify(await query.order("updated_at", { ascending: false }).order("id")
    .range(page * messagePageSize, (page + 1) * messagePageSize - 1)) ?? [];
}

export async function readManagedMessage(target: string, status: StaffMessage["status"], author: string | null) {
  let query = supabaseAdmin.from("communication_messages").select(messageFields).eq("id", target).eq("status", status);
  if (author) query = query.eq("author_id", author);
  return verify(await query.maybeSingle()) as StaffMessage | null;
}

export async function readMessageReport(target: string) {
  const [recipients, deliveries] = await Promise.all([
    readPages(async (start, end) => verify(await supabaseAdmin.from("communication_message_recipients")
      .select("employee_id,employee_name,requires_acknowledgment,read_at,acknowledged_at,archived_at,reminded_at,response_choice,responded_at").eq("message_id", target)
      .order("employee_name").order("employee_id").range(start, end)) ?? []),
    readPages(async (start, end) => verify(await supabaseAdmin.from("communication_email_deliveries")
      .select("id,employee_id,kind,submission_status,delivery_status,submitted_at,delivered_at,last_error")
      .eq("message_id", target).order("send_day").order("id").range(start, end)) ?? []),
  ]);
  const emailByEmployee = new Map<string, StaffEmailDelivery[]>();
  for (const delivery of deliveries as StaffEmailDelivery[]) {
    const rows = emailByEmployee.get(delivery.employee_id) ?? [];
    rows.push(delivery);
    emailByEmployee.set(delivery.employee_id, rows);
  }
  return recipients.map(recipient => ({ ...recipient, email: emailByEmployee.get(recipient.employee_id) ?? [] })) as StaffMessageRecipient[];
}

async function readPages<Row>(load: (start: number, end: number) => Promise<Row[]>) {
  const rows: Row[] = [];
  const batchSize = 500;
  for (let start = 0; ; start += batchSize) {
    const batch = await load(start, start + batchSize - 1);
    rows.push(...batch);
    if (batch.length < batchSize) return rows;
  }
}
