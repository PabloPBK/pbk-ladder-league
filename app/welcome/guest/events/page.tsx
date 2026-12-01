import type { Metadata } from "next";
import Link from "next/link";
import { AccessLinks } from "../../AccessLinks";

export const metadata: Metadata = { title: "Upcoming Events | PBK Northwest" };

const destinations = [
  { title: "Tournaments", description: "Browse upcoming tournaments and registration details.", href: "https://zz2pickleball.com/tournaments" },
  { title: "Leagues", description: "Find published leagues and open registration sessions.", href: "https://zz2pickleball.com/leagues" },
  { title: "Social Events", description: "Find club gatherings and community events.", href: "/welcome/guest/events/social" },
];

export default function UpcomingEventsPage() {
  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:text-5xl">Upcoming Events</h1>
      <AccessLinks label="Upcoming event categories" destinations={destinations} />
      <p className="mt-7 text-center">
        <Link href="/welcome/guest" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>Back to Members &amp; Guests
        </Link>
      </p>
    </>
  );
}
