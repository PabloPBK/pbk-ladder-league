import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { memberSchedulePath } from "@/lib/data/member-schedule";
import { socialEventDate, socialEventImageUrl, socialEventTime, type SocialEvent } from "@/lib/data/social-events";
import { listPublicSocialEvents } from "@/lib/server/social-events";

export const metadata: Metadata = { title: "Social Events | PBK Northwest" };
export const dynamic = "force-dynamic";

export default async function SocialEventsPage() {
  let events: SocialEvent[] | null = null;
  try {
    events = await listPublicSocialEvents();
  } catch (error) {
    console.error("Unable to load public social events", error);
  }
  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:text-5xl">Social Events</h1>
      {events?.length ? (
        <ul aria-label="Upcoming social events" className="mx-auto grid max-w-xl gap-4">
          {events.map((event) => (
            <li key={event.id} className="rounded-2xl border border-pbk-line bg-pbk-panel p-6">
              {event.image_path && (
                <Image unoptimized src={socialEventImageUrl(event.id)} alt={event.image_alt}
                  width={540} height={540} className="mb-4 h-auto max-h-[36rem] w-full rounded-lg object-contain" />
              )}
              <time dateTime={event.event_date} className="text-sm font-semibold text-pbk-gold">
                {socialEventDate(event.event_date)}{event.start_time && ` · ${socialEventTime(event.start_time)} PT`}
              </time>
              <h2 className="mt-2 text-2xl font-bold">{event.title}</h2>
              <p className="mt-1 text-sm text-pbk-muted">{event.location}</p>
              {event.description && <p className="mt-3 whitespace-pre-wrap break-words text-pbk-muted">{event.description}</p>}
              {event.registration_url && <Link href={event.registration_url} prefetch={false} className="mt-4 inline-block rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover">Register for {event.title}</Link>}
            </li>
          ))}
        </ul>
      ) : (
        <section aria-label="Social event listings" className="mx-auto max-w-xl rounded-2xl border border-pbk-line bg-pbk-panel p-6 text-center">
          <p className="text-pbk-muted">{events ? "No upcoming social events are listed here yet." : "Social event listings are temporarily unavailable."}</p>
          <Link href={memberSchedulePath} prefetch={false} className="mt-4 inline-block rounded text-sm font-semibold text-pbk-blue-light hover:underline">
            See today’s club announcements
          </Link>
        </section>
      )}
      <p className="mt-7 text-center">
        <Link href="/welcome/guest/events" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>Back to Upcoming Events
        </Link>
      </p>
    </>
  );
}
