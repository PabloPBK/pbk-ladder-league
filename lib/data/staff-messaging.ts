import { communicationPriorities, isEmployeeId, optionalCommunicationUrl } from "@/lib/data/staff-communications";
import { isStaffFacility, type StaffFacility } from "@/lib/data/staff-facilities";

export const staffUnreadPath = "/api/staff-communications/unread";
export const staffEmailWorkerPath = "/api/staff-communications/email/process";
export const messagePageSize = 30;

export type MessagePriority = typeof communicationPriorities[number];
export type DraftFields = {
  subject: string;
  body: string;
  url: string | null;
  priority: MessagePriority;
  requires_acknowledgment: boolean;
  notify_by_email: boolean;
  audience_all: boolean;
  audience_facilities: StaffFacility[];
  audience_positions: string[];
  audience_employees: string[];
};

export type StaffMessage = DraftFields & {
  id: string;
  revision: string;
  sender_name: string | null;
  status: "draft" | "sent";
  updated_at: string;
  sent_at: string | null;
  archived_at: string | null;
};

export type StaffInboxMessage = {
  message_id: string;
  subject: string;
  body: string | null;
  url: string | null;
  priority: MessagePriority;
  sender_name: string;
  sent_at: string;
  requires_acknowledgment: boolean;
  read_at: string | null;
  acknowledged_at: string | null;
  reminded_at: string | null;
  archived_at: string | null;
  unread: boolean;
};

export type AudienceEmployee = {
  id: string;
  name: string;
  position: string;
  facilities: StaffFacility[];
  has_login: boolean;
  email_opted_in: boolean;
};

export type SubmissionStatus = "pending" | "processing" | "submitted" | "failed" | "unconfirmed" | "skipped";
export type DeliveryStatus = "delivered" | "delivery_delayed" | "bounced" | "complained" | "suppressed" | "failed";
export type StaffEmailDelivery = {
  id: string;
  employee_id: string;
  kind: "message" | "reminder";
  submission_status: SubmissionStatus;
  delivery_status: DeliveryStatus | null;
  submitted_at: string | null;
  delivered_at: string | null;
  last_error: string | null;
};

export type StaffMessageRecipient = {
  employee_id: string;
  employee_name: string;
  read_at: string | null;
  acknowledged_at: string | null;
  archived_at: string | null;
  reminded_at: string | null;
  email: StaffEmailDelivery[];
};

export type StaffUnread = { available: boolean; count: number };
export const receiptOperations = ["open", "acknowledge", "archive", "restore"] as const;
export type ReceiptOperation = typeof receiptOperations[number];
export type MessageActionResult = { error?: string; message?: string };

export function readDraft(form: FormData): DraftFields {
  const submittedSubject = form.get("subject");
  const submittedBody = form.get("body");
  const subject = typeof submittedSubject === "string" ? submittedSubject.trim() : "";
  const body = typeof submittedBody === "string" ? submittedBody.trim() : "";
  const priority = form.get("priority");
  const facilities = [...new Set(form.getAll("facility"))];
  const positions = [...new Set(form.getAll("position"))];
  const employees = [...new Set(form.getAll("employee"))];
  const rawUrl = form.get("url");
  if (!subject || subject.length > 180 || [...subject].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      !body || body.length > 20_000 ||
      !communicationPriorities.some(value => value === priority) || !facilities.every(isStaffFacility) ||
      !positions.every(value => typeof value === "string" && value.length > 0 && value.length <= 150) ||
      !employees.every(isEmployeeId) || (typeof rawUrl === "string" && rawUrl.length > 2048)) {
    throw new Error("Enter a subject and message, then check the priority, link, and audience.");
  }
  let url;
  try {
    url = optionalCommunicationUrl(rawUrl);
    if (url && url.length > 2048) throw new Error("URL too long");
  } catch {
    throw new Error("Enter a valid HTTP or HTTPS link.");
  }
  return {
    subject, body, url, priority: priority as MessagePriority,
    requires_acknowledgment: form.get("requires_acknowledgment") === "on",
    notify_by_email: form.get("notify_by_email") === "on",
    audience_all: form.get("audience_all") === "on",
    audience_facilities: facilities,
    audience_positions: positions as string[],
    audience_employees: employees,
  };
}

export function staffMessageUrl(options: { tab?: string; message?: string; report?: string; edit?: string; preview?: string; page?: number } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) if (value) params.set(key, String(value));
  const query = params.toString();
  return "/admin/staff-communications" + (query ? "?" + query : "");
}

export const newStaffMessageUrl = staffMessageUrl({ tab: "drafts", edit: "new" });
