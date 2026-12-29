import type { MessagePriority, StaffInboxMessage } from "./staff-messaging";

export const stationPinPattern = /^[0-9]{6}$/;
export const stationSessionMs = 120_000;
export const boardDisplayDurations = [
  { days: null, label: "Until removed" },
  { days: 1, label: "24 hours" },
  { days: 7, label: "7 days" },
] as const;
export type BoardDisplayDays = (typeof boardDisplayDurations)[number]["days"];

export function readBoardDisplayDays(value: unknown) {
  return boardDisplayDurations.find(({ days }) => value === String(days ?? "indefinite"))?.days;
}

export function boardDisplayDurationLabel(days: BoardDisplayDays) {
  return boardDisplayDurations.find(option => option.days === days)?.label ?? "Until removed";
}

export const boardUrgencyLevels = [
  { id: "low", label: "Low Level" },
  { id: "normal", label: "Normal" },
  { id: "important", label: "Important" },
  { id: "urgent", label: "Urgent" },
] as const;

export type BoardUrgency = typeof boardUrgencyLevels[number]["id"];

export function readBoardUrgency(value: unknown) {
  return boardUrgencyLevels.find(level => level.id === value)?.id;
}

export type StationAnnouncement = {
  id: string;
  title: string;
  urgency: BoardUrgency;
  body: string;
  posted_at: string;
  expires_at: string | null;
};

export type ManagedStationAnnouncement = StationAnnouncement & {
  can_remove: boolean;
  revision: string;
  message_id: string | null;
};
export type BoardAcknowledgmentAlert = { count: number; messageId: string | null };

export type StationBroadcast = {
  id: string;
  subject: string;
  priority: MessagePriority;
  sent_at: string;
  requires_acknowledgment: boolean;
  pending_acknowledgments: number;
};

export type StationEmployee = { id: string; name: string; pinReady: boolean };

export type StationHome = {
  employees: StationEmployee[];
  announcements: StationAnnouncement[];
};

export type StationPendingMessage = Pick<StaffInboxMessage,
  "message_id" | "subject" | "unread" | "sent_at" | "requires_acknowledgment" | "acknowledged_at"> & { response_pending?: boolean };
