export const memberSchedulePath = "/welcome/guest/schedule";
export const memberAnnouncementsPath = "/admin/facility-schedule/announcements";
export const memberAnnouncementsMaxLength = 1500;

const facilityClock = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function lynnwoodClock(now = new Date()) {
  const parts = facilityClock.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return { date: `${part("year")}-${part("month")}-${part("day")}`, time: `${part("hour")}:${part("minute")}` };
}

export function formatActivityTime(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;
}

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function label(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

type MemberActivity = {
  start: string;
  end: string;
  name: string;
  levels: string[];
};

const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function upcomingMemberActivities(
  schedule: { schedule_date?: string; events: unknown[] } | null,
  now = new Date(),
): MemberActivity[] {
  const { date, time } = lynnwoodClock(now);
  if (!schedule || (schedule.schedule_date && schedule.schedule_date !== date) || !Array.isArray(schedule.events)) return [];

  const activities = new Map<string, MemberActivity>();
  for (const entry of schedule.events) {
    const event = fields(entry);
    const start = label(event.start);
    const end = label(event.end);
    const type = label(event.type);
    if (!clockTime.test(start) || !clockTime.test(end) || start >= end || end <= time || !type) continue;
    const name = type === "Custom" ? label(event.customType) || "Special Event" : type;
    const key = JSON.stringify([name, start, end]);
    const activity = activities.get(key) ?? { start, end, name, levels: [] };
    const assignments = Array.isArray(event.assignments) ? event.assignments : [];
    for (const assignment of assignments) {
      const { level, customLevel } = fields(assignment);
      const name = label(level === "Custom" ? customLevel : level);
      if (name && !activity.levels.includes(name)) activity.levels.push(name);
    }
    activities.set(key, activity);
  }

  return Array.from(activities.values()).sort((a, b) =>
    a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.name.localeCompare(b.name)
  );
}

export function readMemberAnnouncements(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
