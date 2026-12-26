import { lynnwoodClock } from "./member-schedule";

const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minutesBeforeEnd = 15;

export function linkedLeagueEndTime(
  schedule: { schedule_date?: string; events: unknown[] } | null,
  eventId: string,
  eventDate: string,
) {
  if (schedule?.schedule_date !== eventDate || !Array.isArray(schedule.events)) return null;
  const matches = schedule.events.flatMap((entry) => {
    const event = entry as { type?: string; leagueSnapshot?: { eventId?: string }; start?: string; end?: string } | null;
    if (event?.type !== "League" || event.leagueSnapshot?.eventId !== eventId
      || !event.start || !event.end || !clockTime.test(event.start) || !clockTime.test(event.end) || event.end <= event.start) return [];
    return [event.end];
  });
  const distinct = [...new Set(matches)];
  return distinct.length === 1 ? distinct[0] : null;
}

export function leagueCourtCutoffReached(eventDate: string, endTime: string | null, now = new Date()) {
  if (!endTime || !clockTime.test(endTime)) return false;
  const { date, time } = lynnwoodClock(now);
  if (date !== eventDate) return date > eventDate;
  const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  return minutes(time) >= minutes(endTime) - minutesBeforeEnd;
}
