export const panelClass = "space-y-4 rounded-2xl border border-pbk-line bg-pbk-panel p-4 sm:p-5";
export const inputClass = "w-full rounded-lg border border-pbk-line bg-pbk-background px-3 py-2 text-white";
export const submitClass = "rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink disabled:opacity-50";
export const secondaryClass = "inline-flex rounded-lg border border-pbk-line px-4 py-2 text-sm font-semibold hover:bg-pbk-sidebar disabled:opacity-50";

export const messageTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
});

export const priorityClass: Record<string, string> = {
  low: "bg-pbk-background text-pbk-muted",
  normal: "bg-pbk-sidebar text-white",
  important: "bg-amber-950 text-amber-200",
  urgent: "bg-red-950 text-red-200",
};

export function formatTime(date: string | null) {
  return date ? messageTime.format(new Date(date)) + " PT" : "—";
}
