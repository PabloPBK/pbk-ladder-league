import "server-only";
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

export async function readFacilitySchedule(db = getTVDatabase()) {
  const { data, error } = await db.from("facility_schedule")
    .select("facility_id, schedule_data, updated_at").eq("facility_id", FACILITY_ID).maybeSingle();
  if (error) throw error;
  return data as ScheduleRow | null;
}
