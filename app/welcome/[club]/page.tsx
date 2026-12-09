import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { staffFacilities } from "@/lib/data/staff-facilities";
import { OPERATIONS_HUB_ORIGIN, staffLoginLocation, staffLocationLoginPath } from "@/lib/data/staff-login";
import { WelcomeChoices } from "../WelcomeChoices";

type ClubAccessProps = { params: Promise<{ club: string }> };

export function generateStaticParams() {
  return staffFacilities.map(({ code }) => ({ club: code }));
}

export async function generateMetadata({ params }: ClubAccessProps): Promise<Metadata> {
  const location = staffLoginLocation((await params).club);
  if (!location) notFound();
  return { title: `Pickleball Kingdom ${location.label} | Access` };
}

export default async function ClubAccessPage({ params }: ClubAccessProps) {
  const location = staffLoginLocation((await params).club);
  if (!location) notFound();
  const isPoulsbo = location.code === "poulsbo";

  return (
    <>
      <h1 className="mb-8 text-center text-4xl font-black tracking-tight sm:mb-11 sm:text-5xl">
        Pickleball Kingdom {location.label}
      </h1>
      <WelcomeChoices
        label={`${location.label} access options`}
        choices={[
          {
            title: "Staff Access",
            description: isPoulsbo ? "Sign in to Club Rating" : "Sign in to the Operations Hub",
            href: new URL(staffLocationLoginPath(location.code), OPERATIONS_HUB_ORIGIN).href,
            primary: true,
          },
          {
            title: "Member or Guest Access",
            description: isPoulsbo ? "Under construction" : "Schedules, standings, and upcoming events",
            href: isPoulsbo ? "/welcome/poulsbo/guest" : "/welcome/guest",
          },
        ]}
      />
      {isPoulsbo && <p className="mt-5 text-center text-sm text-pbk-muted">Other Poulsbo staff tools are under construction.</p>}
      <p className="mt-7 text-center">
        <Link href="/welcome" className="rounded text-sm font-semibold text-pbk-blue-light hover:underline">Choose a different location</Link>
      </p>
    </>
  );
}
