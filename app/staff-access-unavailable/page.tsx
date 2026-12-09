import Link from "next/link";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { staffLoginLocation } from "@/lib/data/staff-login";

export default async function StaffAccessUnavailable({ searchParams }: {
  searchParams: Promise<{ location?: string | string[] }>;
}) {
  const location = staffLoginLocation((await searchParams).location);
  return (
    <main className="pbk-operations grid min-h-svh place-items-center bg-pbk-background p-6 text-white">
      <section className="max-w-lg space-y-4 rounded-2xl border border-pbk-line bg-pbk-panel p-6">
        <h1 className="text-2xl font-bold">Staff access unavailable</h1>
        <p className="text-pbk-muted">Contact the Operations Hub owner if you need your staff access restored.</p>
        <SignOutButton />
        <Link
          href={location ? `/welcome/${location.code}` : "/welcome/guest"}
          className="text-sm font-semibold text-pbk-blue-light underline"
        >
          {location ? `Back to ${location.label} access` : "Member and guest access"}
        </Link>
      </section>
    </main>
  );
}
