export const communicationFacilities = ["lynnwood", "poulsbo"] as const;
export type CommunicationFacility = typeof communicationFacilities[number];
export const communicationPriorities = ["normal", "important", "urgent"] as const;
export type CommunicationPriority = typeof communicationPriorities[number];
export type CommunicationStatus = "draft" | "published" | "archived";

export function normalizePreferredEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function optionalCommunicationUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const url = new URL(value.trim());
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Enter a valid HTTP or HTTPS link.");
  }
  return url.href;
}

export type CommunicationEmployee = {
  id: string;
  staff_user_id: string | null;
  display_name: string;
  preferred_email: string;
  facilities: CommunicationFacility[];
  position: string;
  active: boolean;
  email_notifications: boolean;
};

export type StaffCommunication = {
  id: string;
  author_id: string;
  subject: string;
  body: string;
  related_url: string | null;
  priority: CommunicationPriority;
  status: CommunicationStatus;
  requires_acknowledgment: boolean;
  published_at: string | null;
};

export type CommunicationRecipient = {
  message_id: string;
  employee_id: string;
  read_at: string | null;
  acknowledged_at: string | null;
};
