import { communicationPriorities, isEmployeeId, optionalCommunicationUrl } from "@/lib/data/staff-communications";
import { isStaffFacility, type StaffFacility } from "@/lib/data/staff-facilities";
import { normalizedStaffPosition } from "./staff-positions";
import { readBoardDisplayDays, type BoardDisplayDays } from "./staff-message-station";

export const staffUnreadPath = "/api/staff-communications/unread";
export const staffEmailWorkerPath = "/api/staff-communications/email/process";
export const messagePageSize = 30;

export type MessagePriority = typeof communicationPriorities[number];
export const acknowledgmentModes = ["none", "all", "selected"] as const;
export type AcknowledgmentMode = typeof acknowledgmentModes[number];
export type AcknowledgmentSelection = {
  acknowledgment_mode: AcknowledgmentMode | null;
  acknowledgment_employees: string[];
};

export function acknowledgmentMode(selection: AcknowledgmentSelection & { requires_acknowledgment: boolean; audience_all: boolean }): AcknowledgmentMode {
  return selection.acknowledgment_mode ?? (selection.requires_acknowledgment || selection.audience_all ? "all" : "none");
}

export function acknowledgmentRecipients<T extends { id: string }>(
  recipients: T[], selection: AcknowledgmentSelection & { requires_acknowledgment: boolean; audience_all: boolean },
) {
  const mode = acknowledgmentMode(selection);
  const selected = new Set(selection.acknowledgment_employees);
  return recipients.filter(person => mode === "all" || (mode === "selected" && selected.has(person.id)));
}

export const defaultResponseOptions = ["Yes", "No", "Maybe"] as const;
export function readResponseOptions(form: FormData): string[] {
  if (form.get("enable_responses") !== "on") return [];
  const options = [1, 2, 3].map(index => {
    const value = form.get("response_option_" + index);
    return typeof value === "string" ? value.trim() : "";
  });
  if (options.some(option => !option || option.length > 60 || [...option].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) ||
      new Set(options.map(option => option.toLowerCase())).size !== 3) {
    throw new Error("Enter three different response choices, each up to 60 characters.");
  }
  return options;
}

export type DraftFields = AudienceSelection & AcknowledgmentSelection & {
  response_options: string[];
  subject: string;
  body: string;
  url: string | null;
  priority: MessagePriority;
  requires_acknowledgment: boolean;
  notify_by_email: boolean;
  post_to_lynnwood_board: boolean;
  lynnwood_board_display_days: BoardDisplayDays;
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
  response_options: string[];
  response_choice: number | null;
  responded_at: string | null;
  response_closed: boolean;
};

export type AudienceEmployee = {
  id: string;
  name: string;
  position: string;
  facilities: StaffFacility[];
  has_login: boolean;
  email_opted_in: boolean;
};

export const recipientModes = [
  { id: "individual", label: "Individual employees" },
  { id: "all", label: "All active employees" },
  { id: "facility", label: "By facility" },
  { id: "position", label: "By job position" },
  { id: "custom", label: "Custom combination" },
] as const;

export type RecipientMode = typeof recipientModes[number]["id"];
export type AudienceFilters = {
  audience_all: boolean;
  audience_facilities: StaffFacility[];
  audience_positions: string[];
  audience_employees: string[];
};
export type AudienceSelection = AudienceFilters & { audience_mode: RecipientMode | null };

export function isRecipientMode(value: unknown): value is RecipientMode {
  return recipientModes.some(mode => mode.id === value);
}

export function recipientModeFor(selection?: AudienceSelection): RecipientMode {
  if (!selection) return "individual";
  if (selection.audience_mode) return selection.audience_mode;
  if (selection.audience_all) return "all";
  const hasFacilities = selection.audience_facilities.length > 0;
  const hasPositions = selection.audience_positions.length > 0;
  const hasEmployees = selection.audience_employees.length > 0;
  if ([hasFacilities, hasPositions, hasEmployees].filter(Boolean).length > 1) return "custom";
  if (hasFacilities) return "facility";
  return hasPositions ? "position" : "individual";
}

export function selectRecipientMode(mode: RecipientMode, filters?: AudienceFilters): AudienceFilters & { audience_mode: RecipientMode } {
  return {
    audience_mode: mode,
    audience_all: mode === "all",
    audience_facilities: mode === "facility" || mode === "custom" ? filters?.audience_facilities ?? [] : [],
    audience_positions: mode === "position" || mode === "custom"
      ? [...new Set((filters?.audience_positions ?? []).map(normalizedStaffPosition))] : [],
    audience_employees: mode === "individual" || mode === "custom" ? filters?.audience_employees ?? [] : [],
  };
}

export const locationGroups = [
  { label: "Lynnwood", codes: ["lynnwood"] },
  { label: "Poulsbo", codes: ["poulsbo"] },
  { label: "Both locations", codes: ["lynnwood", "poulsbo"] },
] as const;

export function locationSelection(codes: readonly StaffFacility[]) {
  return selectRecipientMode("facility", {
    audience_all: false, audience_facilities: [...codes], audience_employees: [], audience_positions: [],
  });
}

export function messageLocation(selection: AudienceSelection) {
  if (recipientModeFor(selection) !== "facility") return null;
  const selected = new Set(selection.audience_facilities);
  return locationGroups.find(group =>
    group.codes.length === selected.size && group.codes.every(code => selected.has(code))
  )?.label ?? null;
}

export function resolveMessageAudience(audience: AudienceEmployee[], filters: AudienceFilters) {
  const matches = new Map<string, AudienceEmployee>();
  const positions = new Set(filters.audience_positions.map(normalizedStaffPosition));
  // The audience RPC supplies eligible employees. Sending recomputes this union in the database.
  for (const employee of audience) {
    if (filters.audience_all ||
        employee.facilities.some(facility => filters.audience_facilities.includes(facility)) ||
        positions.has(normalizedStaffPosition(employee.position)) || filters.audience_employees.includes(employee.id)) {
      matches.set(employee.id, employee);
    }
  }
  return [...matches.values()];
}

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
  requires_acknowledgment: boolean | null;
  read_at: string | null;
  acknowledged_at: string | null;
  archived_at: string | null;
  reminded_at: string | null;
  response_choice: number | null;
  responded_at: string | null;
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
  const mode = form.get("recipient_mode");
  const rawAckMode = form.get("acknowledgment_mode");
  const ackMode = acknowledgmentModes.find(choice => choice === rawAckMode) ?? null;
  const ackEmployees = ackMode === "selected" ? [...new Set(form.getAll("acknowledgment_employee"))] : [];
  if ((rawAckMode !== null && !ackMode) || !ackEmployees.every(isEmployeeId)) {
    throw new Error("Choose a valid acknowledgment option.");
  }
  const rawUrl = form.get("url");
  const postToBoard = form.get("post_to_lynnwood_board") === "on";
  const boardDisplayDays = readBoardDisplayDays(form.get("lynnwood_board_display_days") ?? "indefinite");
  if (!subject || subject.length > 180 || [...subject].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      !body || body.length > 20_000 ||
      !communicationPriorities.some(value => value === priority) || !facilities.every(isStaffFacility) ||
      !positions.every(value => typeof value === "string" && value.length > 0 && value.length <= 150) ||
      !employees.every(isEmployeeId) || (mode !== null && !isRecipientMode(mode)) ||
      (typeof rawUrl === "string" && rawUrl.length > 2048)) {
    throw new Error("Enter a subject and message, then check the priority, link, and audience.");
  }
  if (postToBoard && (subject.length > 120 || body.length > 1200)) {
    throw new Error("For the employee board, keep the subject within 120 characters and the message within 1,200 characters.");
  }
  if (postToBoard && boardDisplayDays === undefined) throw new Error("Choose a valid Employee Board display duration.");
  let url;
  try {
    url = optionalCommunicationUrl(rawUrl);
    if (url && url.length > 2048) throw new Error("URL too long");
  } catch {
    throw new Error("Enter a valid HTTP or HTTPS link.");
  }
  const legacySelection = {
    audience_mode: null,
    audience_all: form.get("audience_all") === "on",
    audience_facilities: facilities,
    audience_positions: positions as string[],
    audience_employees: employees,
  };
  const selection = selectRecipientMode(mode ?? recipientModeFor(legacySelection), legacySelection);
  return {
    ...selection,
    subject, body, url, priority: priority as MessagePriority,
    response_options: readResponseOptions(form),
    acknowledgment_mode: ackMode,
    acknowledgment_employees: ackEmployees,
    requires_acknowledgment: ackMode ? ackMode !== "none" : selection.audience_all || form.get("requires_acknowledgment") === "on",
    notify_by_email: form.get("notify_by_email") === "on",
    post_to_lynnwood_board: postToBoard,
    lynnwood_board_display_days: postToBoard ? boardDisplayDays ?? null : null,
  };
}

export function readBoardEmployeeDraft(form: FormData) {
  const fields = new FormData();
  for (const [name, value] of form) fields.append(name, value);
  fields.set("subject", form.get("title") ?? "");
  fields.set("priority", form.get("urgency") ?? "normal");
  fields.set("lynnwood_board_display_days", form.get("duration") ?? "indefinite");
  fields.set("notify_by_email", "on");
  return readDraft(fields);
}

export function staffMessageUrl(options: { tab?: string; message?: string; report?: string; edit?: string; preview?: string; page?: number } = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) if (value) params.set(key, String(value));
  const query = params.toString();
  return "/admin/staff-communications" + (query ? "?" + query : "");
}

export const newStaffMessageUrl = staffMessageUrl({ tab: "drafts", edit: "new" });
