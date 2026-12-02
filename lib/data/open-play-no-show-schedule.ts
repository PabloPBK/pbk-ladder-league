export const scheduleHistoryDays = 3;

export function recentOpenPlayDates(today: string) {
  return Array.from({ length: scheduleHistoryDays }, (_, index) => {
    const date = new Date(today + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() - index - 1);
    return date.toISOString().slice(0, 10);
  });
}

export type ScheduledOpenPlay = { name: string; start: string; end: string };

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;

export function scheduledOpenPlays(snapshot: unknown) {
  if (!Array.isArray(snapshot)) return [];
  const sessions = new Map<string, ScheduledOpenPlay>();
  for (const event of snapshot) {
    const { start, end, levels } = event ?? {};
    if (typeof start !== "string" || typeof end !== "string" || !clock.test(start) || !clock.test(end) || start >= end) continue;

    const names = Array.isArray(levels) ? levels.filter((level): level is string =>
      typeof level === "string" && !!level.trim()) : [];
    for (const level of names.length ? names : [""]) {
      const cleaned = level.trim();
      const name = (cleaned ? `${cleaned} · Open Play` : "Open Play").slice(0, 160);
      sessions.set(JSON.stringify([start, end, name]), { name, start, end });
    }
  }
  return [...sessions.values()].sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}

const fileTimeRange = /(?<!\d)([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)?\s*(?:to|[-–—])\s*([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm)?(?!\d)/i;

function normalizeRosterLabel(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^a-z0-9.+]+/g, " ").trim();
}

function matchesFileTime(time: string, hour: string, minutes: string | undefined, period: string | undefined) {
  const [scheduledHour, scheduledMinute] = time.split(":").map(Number);
  const fileHour = Number(hour);
  if (scheduledMinute !== Number(minutes ?? "00")) return false;
  if (period) return fileHour >= 1 && fileHour <= 12
    && scheduledHour === fileHour % 12 + (period.toLowerCase() === "pm" ? 12 : 0);
  return fileHour <= 12 ? ((scheduledHour + 11) % 12) + 1 === fileHour || scheduledHour === fileHour
    : scheduledHour === fileHour;
}

export function suggestOpenPlayForRoster(filename: string, sessions: ScheduledOpenPlay[]) {
  const base = filename.replace(/\.csv$/i, "");
  const time = base.match(fileTimeRange);
  const label = ` ${normalizeRosterLabel(time ? base.replace(time[0], " ") : base)} `;

  const matches = sessions.filter((session) => {
    if (time && (!matchesFileTime(session.start, time[1], time[2], time[3])
      || !matchesFileTime(session.end, time[4], time[5], time[6]))) return false;
    if (sessions.length === 1) return true;

    const level = normalizeRosterLabel(session.name.replace(/\s*·\s*Open Play$/i, ""));
    if (!level || level === "open play") return false;
    const alternate = level === "competitive" ? "comp" : level === "intermediate" ? "int" : "";
    return label.includes(` ${level} `) || (alternate && label.includes(` ${alternate} `));
  });
  return matches.length === 1 ? matches[0] : undefined;
}
