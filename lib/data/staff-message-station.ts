import type { StaffInboxMessage } from "./staff-messaging";

export const lynnwoodStationEmail = "info@pickleballkingdomlynnwood.com";
export const stationPinPattern = /^[0-9]{6}$/;
export const stationSessionMs = 120_000;

export type StationAnnouncement = {
  id: string;
  title: string;
  body: string;
  posted_at: string;
  expires_at: string | null;
};

export type ManagedStationAnnouncement = StationAnnouncement & { can_remove: boolean };

export type StationEmployee = { id: string; name: string; pinReady: boolean };

export type StationHome = {
  employees: StationEmployee[];
  announcements: StationAnnouncement[];
};

export type StationPendingMessage = Pick<StaffInboxMessage,
  "message_id" | "subject" | "unread" | "sent_at" | "requires_acknowledgment" | "acknowledged_at">;
