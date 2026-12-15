import { normalizedStaffPosition } from "./staff-positions";

export const communicationFacilities = ["lynnwood", "poulsbo"] as const;
export type CommunicationFacility = typeof communicationFacilities[number];
export const communicationPriorities = ["low", "normal", "important", "urgent"] as const;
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
  secondary_email: string | null;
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

export type EmployeeAccountOption = { id: string; label: string };
export type EmployeeAccountReview = EmployeeAccountOption & { review: string[] };
export type EmployeeActionResult = { error?: string; message?: string };
export const communicationsPath = "/admin/staff-communications";

export function isEmployeeId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function readEmployeeProfile(form: FormData) {
  const rawName = form.get("display_name");
  const rawPosition = form.get("position");
  const display_name = typeof rawName === "string" ? rawName.trim() : "";
  const position = typeof rawPosition === "string" ? normalizedStaffPosition(rawPosition) : "";
  const preferred_email = normalizePreferredEmail(form.get("preferred_email"));
  const secondary = form.get("secondary_email");
  const secondaryEmail = normalizePreferredEmail(secondary);
  if (secondary !== null && (typeof secondary !== "string" ||
      (secondary.trim() && (!secondaryEmail || secondaryEmail === preferred_email)))) return null;
  const selected = new Set(form.getAll("facilities"));
  const facilities = communicationFacilities.filter(facility => selected.has(facility));
  if (!display_name || display_name.length > 150 || !preferred_email || typeof rawPosition !== "string" ||
      position.length > 150 || !facilities.length || facilities.length !== selected.size) return null;
  return { display_name, preferred_email, ...(secondary !== null ? { secondary_email: secondaryEmail } : {}),
    facilities, position, active: form.get("active") === "on",
    email_notifications: form.get("email_notifications") === "on" };
}
