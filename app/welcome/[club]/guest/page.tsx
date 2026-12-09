import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  title: "Members & Guests | Pickleball Kingdom Poulsbo",
};

export function generateStaticParams() {
  return [{ club: "poulsbo" }];
}

export default async function PoulsboGuestPage({ params }: { params: Promise<{ club: string }> }) {
  if ((await params).club !== "poulsbo") notFound();

  return (
    <section className="mx-auto max-w-xl rounded-2xl border border-pbk-line bg-pbk-panel p-7 text-center sm:p-9">
      <h1 className="text-3xl font-black">Pickleball Kingdom Poulsbo</h1>
      <h2 className="mt-4 text-xl font-bold text-pbk-gold">Member or Guest Access</h2>
      <p className="mt-2 text-pbk-muted">This area is under construction.</p>
      <Link href="/welcome/poulsbo" className="mt-6 inline-block rounded text-sm font-semibold text-pbk-blue-light hover:underline">
        Back to Poulsbo access
      </Link>
    </section>
  );
}
