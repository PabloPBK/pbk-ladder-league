import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { memberSchedulePath, readMemberAnnouncements } from "@/lib/data/member-schedule";
import { readFacilitySchedule } from "@/lib/server/facility-schedule";
import { AnnouncementForm } from "./AnnouncementForm";

export default async function Announcements({ facility }: { facility: "lynnwood" | "poulsbo" }) {
  const poulsbo = facility === "poulsbo";
  const row = await readFacilitySchedule(undefined, facility).catch((error) => {
    console.error("Unable to load public announcements", error);
    return null;
  });

  return (
    <AppLayout title={poulsbo ? "Poulsbo Public Announcements" : "Lynnwood Public Announcements"} backLink={{ href: poulsbo ? "/admin/poulsbo-operations" : "/admin/programs/facility", label: "Facility Operations" }} description="Post important information on Today’s Schedule for members and guests.">
      <div className="max-w-3xl space-y-5">
        <div className="flex flex-wrap gap-5 text-sm font-semibold text-pbk-blue-light">
          <Link href={`https://pbknw.com${poulsbo ? "/welcome/poulsbo/guest" : memberSchedulePath}`} className="hover:underline">View public schedule</Link>
        </div>
        {row ? <AnnouncementForm facility={facility} announcement={readMemberAnnouncements(row.schedule_data.guest_announcements)} /> : (
          <p role="alert" className="rounded-lg border border-pbk-line bg-pbk-panel p-4 text-red-200">
            Couldn’t load the announcements. Reload the page to try again.
          </p>
        )}
      </div>
    </AppLayout>
  );
}
