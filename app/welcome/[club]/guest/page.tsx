import type { Metadata } from "next";
import MemberSchedule from "../../MemberSchedule";

export const dynamic = "force-dynamic";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Today’s Schedule | Pickleball Kingdom Poulsbo",
};

export function generateStaticParams() {
  return [{ club: "poulsbo" }];
}

export default async function PoulsboGuestPage({ params }: { params: Promise<{ club: string }> }) {
  if ((await params).club !== "poulsbo") notFound();

  return <MemberSchedule poulsbo />;
}
