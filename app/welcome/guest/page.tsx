import type { Metadata } from "next";
import Link from "next/link";
import { AccessLinks } from "../AccessLinks";
import { memberSchedulePath } from "@/lib/data/member-schedule";

export const metadata: Metadata = {
  title: "Members & Guests | PBK Northwest",
  description: "View today’s facility schedule, league standings, and upcoming events.",
};

const destinations = [
  { title: "Today’s Schedule", description: "See today’s Lynnwood activities and club announcements.", href: memberSchedulePath },
  { title: "League Standings", description: "Choose a league and season to see the leaderboard.", href: "/display" },
  { title: "Upcoming Events", description: "Browse tournaments, leagues, and social events.", href: "/welcome/guest/events" },
];

export default function GuestAccessPage() {
  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:text-5xl">Members &amp; Guests</h1>
      <AccessLinks label="Member and guest options" destinations={destinations} />
      <p className="mt-7 text-center">
        <Link href="/welcome" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">
          <span aria-hidden="true">← </span>Back to access options
        </Link>
      </p>
    </>
  );
}
