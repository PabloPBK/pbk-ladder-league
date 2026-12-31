import "server-only";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { lynnwoodClock } from "@/lib/data/member-schedule";
import { createClient } from "@supabase/supabase-js";

export const FACILITY_ID = "lynnwood";

export type ScheduleData = {
  facility: string;
  welcome: string;
  announcements: string[];
  events: unknown[];
  schedule_date?: string;
  [key: string]: unknown;
};

export type ScheduleRow = {
  facility_id: string;
  schedule_data: ScheduleData;
  updated_at: string;
};

export function getTVDatabase() {
  const url = process.env.TV_SUPABASE_URL;
  const key = process.env.TV_SUPABASE_SECRET_KEY;

  if (!url || !key) {
    throw new Error("TV_DATABASE_NOT_CONFIGURED");
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function readFacilitySchedule(db = getTVDatabase(), facility: StaffFacility = FACILITY_ID) {
  const { data, error } = await db.from("facility_schedule")
    .select("facility_id, schedule_data, updated_at").eq("facility_id", facility).maybeSingle();
  if (error) throw error;
  if (!data && facility === "poulsbo") {
    return {
      facility_id: facility,
      updated_at: "",
      schedule_data: {
        facility: "Pickleball Kingdom Poulsbo", welcome: "Welcome to Pickleball Kingdom Poulsbo",
        announcements: [], events: [], schedule_date: lynnwoodClock().date,
      },
    } satisfies ScheduleRow;
  }
  return data as ScheduleRow | null;
}

// Only authorized writes create a new club record. A competing first save
// returns no row, just like an optimistic update that lost a race.
export async function writeFacilitySchedule(db: ReturnType<typeof getTVDatabase>, row: ScheduleRow, schedule_data: ScheduleData) {
  const table = db.from("facility_schedule");
  const changes = { schedule_data, updated_at: new Date().toISOString() };
  const query = row.updated_at
    ? table.update(changes).eq("facility_id", row.facility_id).eq("updated_at", row.updated_at)
    : table.upsert({ ...changes, facility_id: row.facility_id }, { onConflict: "facility_id", ignoreDuplicates: true });
  const { data, error } = await query.select("facility_id, schedule_data, updated_at").maybeSingle();
  if (error) throw error;
  return data as ScheduleRow | null;
}
