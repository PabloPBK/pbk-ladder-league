
"use server";

import { revalidatePath } from "next/cache";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  isPB101Date as validDate,
  isPB101Program as validProgram,
  pb101ActivityKey,
  pb101Today,
  preparePB101Activities,
  type PB101ActivityInput,
  type PB101Program as Program,
} from "@/lib/data/pb101-attendance";

type AttendanceRequest = {
  date: string;
  program: Program;
  guestIds: string[];
};

type ActionResult = {
  success: boolean;
  saved: number;
  message: string;
};

function validUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

async function verifyGuests(
  guestIds: string[],
  date: string
): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("pb101_guests")
    .select("id, trial_start_date, trial_end_date")
    .in("id", guestIds);

  if (error || !data || data.length !== guestIds.length) {
    return false;
  }

  return data.every(
    (guest) =>
      guest.trial_start_date <= date &&
      date < guest.trial_end_date
  );
}

// -----------------------------------------------------
// BULK ATTENDANCE
// Complimentary PB101+ activities only.
// -----------------------------------------------------

export async function savePB101Attendance(
  request: AttendanceRequest
): Promise<ActionResult> {
  const user = await requireStaffUser({ modules: ["pb101"], level: "operate" });

  if (!validDate(request.date)) {
    return {
      success: false,
      saved: 0,
      message: "Select a valid attendance date.",
    };
  }

  if (
    !validProgram(request.program) ||
    request.program === "other"
  ) {
    return {
      success: false,
      saved: 0,
      message:
        "Bulk attendance is only available for complimentary PB101+ activities.",
    };
  }

  if (
    !Array.isArray(request.guestIds) ||
    request.guestIds.length === 0
  ) {
    return {
      success: false,
      saved: 0,
      message: "Select at least one guest.",
    };
  }

  const guestIds = [...new Set(request.guestIds)];

  if (
    guestIds.length > 200 ||
    guestIds.some((id) => !validUUID(id))
  ) {
    return {
      success: false,
      saved: 0,
      message: "Invalid guest selection.",
    };
  }

  if (!(await verifyGuests(guestIds, request.date))) {
    return {
      success: false,
      saved: 0,
      message:
        "One or more guests are outside their seven-day trial.",
    };
  }

  // Insert new records only. Do not overwrite
  // attendance records that already exist.
  const records = guestIds.map((guestId) => ({
    guest_id: guestId,
    attendance_date: request.date,
    program: request.program,
    activity_name: null,
    attendance_status: "attended",
    is_included: true,
    charge_amount: 0,
    payment_status: "not_required",
    recorded_by: user.id,
  }));

  const { data: existing, error: lookupError } =
  await supabaseAdmin
    .from("pb101_attendance")
    .select("guest_id")
    .eq("attendance_date", request.date)
    .eq("program", request.program)
    .in("guest_id", guestIds);

if (lookupError) {
  console.error("PB101 bulk lookup error:", lookupError);

  return {
    success: false,
    saved: 0,
    message: "Unable to check existing attendance.",
  };
}

const existingIds = new Set(
  (existing ?? []).map((row) => row.guest_id)
);

const newRecords = records.filter(
  (record) => !existingIds.has(record.guest_id)
);

if (newRecords.length === 0) {
  return {
    success: true,
    saved: 0,
    message: "All selected guests already have attendance recorded.",
  };
}

const { data, error } = await supabaseAdmin
  .from("pb101_attendance")
  .insert(newRecords)
  .select("id");

  if (error) {
    console.error("PB101 bulk attendance error:", error);

    return {
      success: false,
      saved: 0,
      message: "Unable to save bulk attendance.",
    };
  }

  revalidatePath("/admin/pb101/attendance");
  revalidatePath("/admin/pb101/reports");

  const saved = data?.length ?? 0;

  return {
    success: true,
    saved,
    message: `Saved ${saved} new attendance record(s).`,
  };
}

// Save all activities for one guest in a single atomic insert.
// No existing attendance or payment data is overwritten.
export async function savePB101GuestActivities(request: {
  guestId: string;
  activities: PB101ActivityInput[];
}): Promise<ActionResult> {
  const user = await requireStaffUser({ modules: ["pb101"], level: "operate" });
  const fail = (message: string): ActionResult => ({ success: false, saved: 0, message });

  if (!request || !validUUID(request.guestId)) return fail("Select a valid guest.");

  const { data: guest, error: guestError } = await supabaseAdmin
    .from("pb101_guests")
    .select("id, trial_start_date, trial_end_date, status, membership_decision")
    .eq("id", request.guestId)
    .maybeSingle();

  if (guestError || !guest) return fail("Unable to find the selected guest.");

  const today = pb101Today();
  // Maintain the existing active-guest entry policy; historical lookup is read-only.
  if (guest.trial_start_date > today || guest.trial_end_date <= today ||
      ["converted", "declined", "paused"].includes(guest.status) ||
      ["converted", "declined"].includes(guest.membership_decision ?? "")) {
    return fail("Only active trial guests can have new attendance recorded.");
  }

  const prepared = preparePB101Activities(request.activities, guest, today);
  if (!prepared.ok) return fail(prepared.message);

  const dates = [...new Set(prepared.records.map((record) => record.attendance_date))];
  const { data: existing, error: lookupError } = await supabaseAdmin
    .from("pb101_attendance")
    .select("attendance_date, program, activity_name")
    .eq("guest_id", request.guestId)
    .in("attendance_date", dates);

  if (lookupError) {
    console.error("PB101 attendance lookup error:", lookupError);
    return fail("Unable to check existing attendance. No activities were saved.");
  }

  const existingKeys = new Set((existing ?? []).map((record) =>
    pb101ActivityKey(record.attendance_date, record.program, record.activity_name)
  ));
  const duplicateIndex = prepared.records.findIndex((record) =>
    existingKeys.has(pb101ActivityKey(record.attendance_date, record.program, record.activity_name))
  );
  if (duplicateIndex !== -1) {
    return fail(`Activity ${duplicateIndex + 1} is already recorded for this guest on that date. Remove it from the list and try again. No activities were saved.`);
  }

  // PostgreSQL's existing unique indexes also prevent simultaneous duplicate submissions.
  const { error } = await supabaseAdmin
    .from("pb101_attendance")
    .insert(prepared.records.map((record) => ({
      ...record,
      guest_id: request.guestId,
      recorded_by: user.id,
    })));

  if (error) {
    console.error("PB101 guest activities error:", error);
    return fail(error.code === "23505"
      ? "An activity was already recorded for this guest. Refresh the guest history before trying again. No activities were saved."
      : "Unable to save the activities. No activities were saved.");
  }

  revalidatePath("/admin/pb101/attendance");
  revalidatePath("/admin/pb101/reports");

  const saved = prepared.records.length;
  return { success: true, saved, message: `Saved ${saved} guest activit${saved === 1 ? "y" : "ies"}.` };
}
