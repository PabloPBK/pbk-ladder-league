import Link from "next/link";
import { formatActivityTime, lynnwoodClock, readMemberAnnouncements, upcomingMemberActivities } from "@/lib/data/member-schedule";
import { readFacilitySchedule, type ScheduleRow } from "@/lib/server/facility-schedule";

export default async function MemberSchedule({ poulsbo = false }: { poulsbo?: boolean }) {
  let row: ScheduleRow | null = null;
  try {
    row = await readFacilitySchedule(undefined, poulsbo ? "poulsbo" : "lynnwood");
  } catch (error) {
    console.error("Unable to load member schedule", error);
  }

  const now = new Date();
  const { date } = lynnwoodClock(now);
  const displayDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" })
    .format(new Date(`${date}T00:00:00Z`));
  const announcements = readMemberAnnouncements(row?.schedule_data.guest_announcements);
  const activities = upcomingMemberActivities(row?.schedule_data ?? null, now);

  return (
    <>
      <header className="mb-8 text-center">
        <h1 className="text-4xl font-black tracking-tight sm:text-5xl">Today’s Schedule</h1>
        <p className="mt-3 text-pbk-muted">{poulsbo ? "Poulsbo" : "Lynnwood"} · <time dateTime={date}>{displayDate}</time></p>
      </header>

      {announcements && (
        <section aria-labelledby="announcement-heading" className="mx-auto mb-6 max-w-2xl rounded-2xl border border-pbk-gold/40 bg-pbk-panel p-5 sm:p-6">
          <h2 id="announcement-heading" className="text-lg font-bold text-pbk-gold">Club Announcements</h2>
          <p className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-pbk-muted">{announcements}</p>
        </section>
      )}

      <section aria-labelledby="activity-heading" className="mx-auto max-w-2xl rounded-2xl border border-pbk-line bg-pbk-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="activity-heading" className="text-xl font-bold">Today’s Activities</h2>
          <p className="text-sm text-pbk-muted">Pacific time</p>
        </div>
        {activities.length ? (
          <ul className="mt-2 divide-y divide-pbk-line">
            {activities.map(({ start, end, name, levels }) => (
              <li key={JSON.stringify([start, end, name])} className="py-4 last:pb-0 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-4">
                <p className="text-sm font-semibold tabular-nums text-pbk-gold">
                  <time dateTime={start}>{formatActivityTime(start)}</time>
                  {" – "}
                  <time dateTime={end}>{formatActivityTime(end)}</time>
                </p>
                <div className="mt-1 min-w-0 sm:mt-0">
                  <h3 className="font-bold [overflow-wrap:anywhere]">{name}</h3>
                  {levels.length > 0 && <p className="mt-1 text-sm text-pbk-muted [overflow-wrap:anywhere]">{levels.join(" · ")}</p>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-pbk-muted">{row ? "No more activities are scheduled today." : "Today’s schedule is temporarily unavailable."}</p>
        )}
      </section>
      <p className="mt-7 text-center">
        <Link href={poulsbo ? "/welcome/poulsbo" : "/welcome/guest"} className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>{poulsbo ? "Back to Poulsbo access" : "Back to Members & Guests"}
        </Link>
      </p>
    </>
  );
}
