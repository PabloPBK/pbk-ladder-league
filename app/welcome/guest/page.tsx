import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Members & Guests | PBK Northwest",
  description: "View today’s facility schedule, league standings, and upcoming events.",
};

const destinations = [
  { title: "Today’s Schedule", description: "See today’s Lynnwood activities and club announcements.", href: "/schedule" },
  { title: "League Standings", description: "Choose a league and season to see the leaderboard.", href: "/display" },
  { title: "Upcoming Events", description: "Browse upcoming tournaments and registration details.", href: "https://zz2pickleball.com/tournaments" },
];

export default function GuestAccessPage() {
  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:text-5xl">Members &amp; Guests</h1>
      <nav aria-label="Member and guest options" className="mx-auto grid max-w-xl gap-3">
        {destinations.map(({ title, description, href }) => (
          <Link key={href} href={href} prefetch={false} className="flex items-center justify-between gap-4 rounded-2xl border border-pbk-line bg-pbk-panel px-5 py-4 transition-colors hover:border-pbk-blue-light hover:bg-pbk-sidebar sm:px-6 sm:py-5">
            <span>
              <span className="block text-xl font-bold text-pbk-gold">{title}</span>
              <span className="mt-1 block text-sm text-pbk-muted">{description}</span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-2xl text-pbk-blue-light">→</span>
          </Link>
        ))}
      </nav>
      <p className="mt-7 text-center">
        <Link href="/welcome" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>Back to access options
        </Link>
      </p>
    </>
  );
}
