import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { socialEventAdminPath, socialEventDate, socialEventPublicPath } from "@/lib/data/social-events";
import { listStaffSocialEvents, requireSocialEventsStaff } from "@/lib/server/social-events";
import { SocialEventForm } from "./SocialEventForm";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  draft: "Draft saved. This event is hidden on PBKNW.com.",
  published: "Event published on PBKNW.com.",
  existing: "This event was already saved.",
};

export default async function SocialEventAdminPage({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string }> }) {
  try {
    await requireSocialEventsStaff();
  } catch (error) {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect(`/login?next=${socialEventAdminPath}`);
    if (error instanceof Error && error.message === "STAFF_ACCESS_DENIED") notFound();
    throw error;
  }

  const { edit, saved } = await searchParams;
  const events = await listStaffSocialEvents();
  const selected = events.find((event) => event.id === edit);
  if (edit && !selected) notFound();
  const id = selected?.id ?? randomUUID();
  const message = selected && saved && Object.hasOwn(messages, saved) ? messages[saved] : null;

  return (
    <AppLayout title="Social Events" description="Create and publish club gatherings for members and guests.">
      <div className="mb-5 flex flex-wrap gap-5 text-sm font-semibold text-pbk-blue-light">
        <Link href="/admin/events" className="hover:underline">← Event types</Link>
        <Link href={`https://pbknw.com${socialEventPublicPath}`} className="hover:underline">View public Social Events</Link>
      </div>
      {message && <p role="status" className="mb-5 rounded-lg border border-green-700 bg-green-950 p-3 text-green-100">{message}</p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
        <aside className="h-fit rounded-2xl border border-pbk-line bg-pbk-panel p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-bold">Social event listings</h2>
            <Link href={socialEventAdminPath} className="shrink-0 text-sm font-semibold text-pbk-gold hover:underline">New event</Link>
          </div>
          {events.length ? (
            <ul className="divide-y divide-pbk-line">
              {events.map((event) => (
                <li key={event.id} className="py-3">
                  <Link href={`${socialEventAdminPath}?edit=${event.id}`} aria-current={event.id === edit ? "page" : undefined}
                    className="block font-semibold text-pbk-gold hover:underline">{event.title}</Link>
                  <p className="mt-1 text-sm text-pbk-muted">{socialEventDate(event.event_date)} · {event.status === "published" ? "Published" : "Draft"}</p>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-pbk-muted">No social events yet.</p>}
        </aside>
        <SocialEventForm key={selected ? `${id}-${selected.updated_at}` : id} id={id} event={selected} />
      </div>
    </AppLayout>
  );
}
