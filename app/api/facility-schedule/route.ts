import { NextRequest, NextResponse } from "next/server";
import { lynnwoodClock } from "@/lib/data/member-schedule";
import { writeFacilitySchedule, getTVDatabase, readFacilitySchedule, type ScheduleData, type ScheduleRow } from "@/lib/server/facility-schedule";
import { scheduleFacility, staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";
import { requireStaffUser } from "@/lib/server/require-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function handleError(error: unknown) {
  const message = error instanceof Error ? error.message : "";

  if (message === "AUTH_REQUIRED") {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401 }
    );
  }

  if (message === "STAFF_ACCESS_DENIED") {
    return NextResponse.json(
      { error: "Staff access required" },
      { status: 403 }
    );
  }

  console.error("Facility schedule API error:", error);

  return NextResponse.json(
    { error: "Unable to process facility schedule" },
    { status: 500 }
  );
}

// Advance the daily schedule on the first request after midnight.
// An optimistic updated_at condition avoids overwriting a concurrent staff save.
async function getCurrentSchedule(db: ReturnType<typeof getTVDatabase>, facility: StaffFacility) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const row = await readFacilitySchedule(db, facility);
    if (!row) return null;

    const today = lynnwoodClock().date;
    const savedDate = row.schedule_data?.schedule_date;

    // For existing undated schedules, adopt today's date without deleting events.
    // This prevents the first deployment from unexpectedly erasing today's work.
    const nextSchedule: ScheduleData = {
      ...row.schedule_data,
      schedule_date: today,
      events: savedDate && savedDate !== today ? [] : row.schedule_data.events,
    };

    if (savedDate === today) return row;

    const updated = await writeFacilitySchedule(db, row, nextSchedule);
    if (updated) return updated as ScheduleRow;
  }

  throw new Error("SCHEDULE_UPDATE_CONFLICT");
}

// Public read-only access for TV displays.
export async function GET(request: NextRequest) {
  try {
    const facility = scheduleFacility(request.nextUrl.searchParams);
    if (!facility || (facility === "poulsbo" && !staffFacilitiesEnabled())) {
      return NextResponse.json({ error: "Invalid location" }, { status: 400 });
    }
    const db = getTVDatabase();
    const data = await getCurrentSchedule(db, facility);

    if (!data) {
      return NextResponse.json(
        { error: "Facility schedule not found" },
        { status: 404 }
      );
    }

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleError(error);
  }
}

// Staff-only schedule editing.
export async function PUT(request: NextRequest) {
  try {
    const facility = scheduleFacility(request.nextUrl.searchParams);
    if (!facility || (facility === "poulsbo" && !staffFacilitiesEnabled())) {
      return NextResponse.json({ error: "Invalid location" }, { status: 400 });
    }
    await requireStaffUser({ modules: ["facility"], level: "operate" }, facility);

    const body = await request.json().catch(() => null);
    const scheduleData = body?.schedule_data;

    if (
      (body?.facility_id !== undefined && body.facility_id !== facility) ||
      (facility === "poulsbo" && body?.facility_id !== facility) ||
      !scheduleData ||
      typeof scheduleData !== "object" ||
      Array.isArray(scheduleData) ||
      typeof scheduleData.facility !== "string" ||
      typeof scheduleData.welcome !== "string" ||
      !Array.isArray(scheduleData.announcements) ||
      !Array.isArray(scheduleData.events)
    ) {
      return NextResponse.json(
        { error: "Invalid schedule data" },
        { status: 400 }
      );
    }

    const db = getTVDatabase();
    const current = await getCurrentSchedule(db, facility);

    if (!current) {
      return NextResponse.json(
        { error: "Facility schedule not found" },
        { status: 404 }
      );
    }

    const today = lynnwoodClock().date;
    const submittedDate = (scheduleData as ScheduleData).schedule_date;

    // If a staff member left the editor open overnight, do not republish
    // yesterday's events when they press Save & Publish.
    if (submittedDate && submittedDate !== today) {
      return NextResponse.json(
        {
          error:
            "The schedule has moved to a new day. Refresh the page before publishing today's events.",
        },
        { status: 409 }
      );
    }

    const nextSchedule: ScheduleData = {
      ...(scheduleData as ScheduleData),
      // Public announcements are edited independently of the TV schedule.
      guest_announcements: current.schedule_data.guest_announcements,
      schedule_date: today,
    };

    const data = await writeFacilitySchedule(db, current, nextSchedule);

    if (!data) {
      return NextResponse.json(
        {
          error:
            "The schedule changed while you were editing. Refresh and try again.",
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      success: true,
      schedule: data,
    });
  } catch (error) {
    return handleError(error);
  }
}
