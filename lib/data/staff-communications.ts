export const communicationCategories = ["General", "Operations", "Policy", "Maintenance", "Coaching", "Events", "Shift Handoff", "Training", "Safety"] as const;
export const communicationTypes = ["announcement", "acknowledgment", "action", "handoff", "reference"] as const;
export const communicationPriorities = ["normal", "high", "urgent"] as const;
export type CommunicationCategory = typeof communicationCategories[number];
export type CommunicationType = typeof communicationTypes[number];
export type CommunicationPriority = typeof communicationPriorities[number];
export interface StaffCommunication {
  id: string;
  author_id: string;
  subject: string;
  body: string;
  category: CommunicationCategory;
  kind: CommunicationType;
  priority: CommunicationPriority;
  visibility: "all_staff" | "selected";
  pinned: boolean;
  published_at: string;
  expires_at: string | null;
  acknowledgment_due_at: string | null;
  archived_at: string | null;
  version: number;
}
export interface CommunicationRecipient {
  communication_id: string;
  staff_user_id: string;
  acknowledgment_required: boolean;
  acknowledged_at: string | null;
  acknowledged_version: number | null;
}
export function needsAcknowledgment(message: StaffCommunication, recipient: CommunicationRecipient | undefined): boolean {
  return !!recipient?.acknowledgment_required && (!recipient.acknowledged_at || recipient.acknowledged_version !== message.version);
}
export function isActiveCommunication(message: StaffCommunication, now = Date.now()): boolean {
  return !message.archived_at && (!message.expires_at || Date.parse(message.expires_at) > now);
}
export function sortCommunicationBoard(messages: StaffCommunication[]): StaffCommunication[] {
  return [...messages].sort((a,b) => Number(b.pinned)-Number(a.pinned) || Date.parse(b.published_at)-Date.parse(a.published_at));
}
export const categoryColors: Record<CommunicationCategory,string> = {
  General:"border-blue-300 bg-blue-50", Operations:"border-amber-300 bg-amber-50", Policy:"border-red-300 bg-red-50",
  Maintenance:"border-green-300 bg-green-50", Coaching:"border-violet-300 bg-violet-50", Events:"border-orange-300 bg-orange-50",
  "Shift Handoff":"border-slate-300 bg-slate-50", Training:"border-cyan-300 bg-cyan-50", Safety:"border-rose-300 bg-rose-50"
};
