import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { memberSchedulePath, readMemberAnnouncements } from "@/lib/data/member-schedule";
import { readFacilitySchedule } from "@/lib/server/facility-schedule";
import { AnnouncementForm } from "./AnnouncementForm";

export default async function AnnouncementsPage() {
  const row = await readFacilitySchedule().catch((error) => {
    console.error("Unable to load public announcements", error);
    return null;
  });

  return (
    <AppLayout title="Public Announcements" description="Post important information on Today’s Schedule for members and guests.">
      <div className="max-w-3xl space-y-5">
        <div className="flex flex-wrap gap-5 text-sm font-semibold text-pbk-blue-light">
          <Link href="/admin/programs/facility" className="hover:underline">← Facility Operations</Link>
          <Link href={`https://pbknw.com${memberSchedulePath}`} className="hover:underline">View public schedule</Link>
        </div>
        {row ? <AnnouncementForm announcement={readMemberAnnouncements(row.schedule_data.guest_announcements)} /> : (
          <p role="alert" className="rounded-lg border border-pbk-line bg-pbk-panel p-4 text-red-200">
            Couldn’t load the announcements. Reload the page to try again.
          </p>
        )}
      </div>
    </AppLayout>
  );
}
