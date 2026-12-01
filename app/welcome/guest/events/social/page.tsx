import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Social Events | PBK Northwest" };

export default function SocialEventsPage() {
  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:text-5xl">Social Events</h1>
      <section aria-label="Social event listings" className="mx-auto max-w-xl rounded-2xl border border-pbk-line bg-pbk-panel p-6 text-center">
        <p className="text-pbk-muted">No upcoming social events are listed here yet.</p>
        <Link href="/schedule" prefetch={false} className="mt-4 inline-block rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          See today’s club announcements
        </Link>
      </section>
      <p className="mt-7 text-center">
        <Link href="/welcome/guest/events" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>Back to Upcoming Events
        </Link>
      </p>
    </>
  );
}
