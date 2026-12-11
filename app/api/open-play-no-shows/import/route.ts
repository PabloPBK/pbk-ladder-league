import { NextResponse } from "next/server";
import { noShowFacilityId, noShowFacilityName, noShowMaxFiles, noShowMaxFileSize, readNoShowRoster, validNoShowDate } from "@/lib/data/open-play-no-shows";
import { noShowToday } from "@/lib/data/open-play-no-show-billing";
import { facilityAdminApiDenial, requireFacilityAdmin } from "@/lib/server/require-facility-admin";
import { supabaseAdmin } from "@/lib/supabase-admin";

class ImportInputError extends Error {}

const clock = /^([01]\d|2[0-3]):[0-5]\d$/;

async function readRosterFile(file: FormDataEntryValue, index: number) {
  if (!(file instanceof File) || !/\.csv$/i.test(file.name) || !file.size || file.size > noShowMaxFileSize) {
    throw new ImportInputError("File " + (index + 1) + " must be a non-empty CSV under 500 KB.");
  }
  try {
    return { source_file: file.name.slice(0, 255), players: readNoShowRoster(await file.text()) };
  } catch (error) {
    throw new ImportInputError(file.name + " — " + (error instanceof Error ? error.message : "Unreadable CSV."));
  }
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireFacilityAdmin("open_play", "operate", "lynnwood");
  } catch (error) {
    return facilityAdminApiDenial(error);
  }

  try {
    const form = await request.formData().catch(() => {
      throw new ImportInputError("Unable to read the file upload.");
    });
    const today = noShowToday();
    const files = form.getAll("file");
    const dates = form.getAll("session_date");
    const times = form.getAll("session_time");
    const names = form.getAll("session_name");
    const ends = form.getAll("session_end");
    if (form.getAll("facility_id").some((facility) => facility !== noShowFacilityId)) {
      throw new ImportInputError("This queue only accepts rosters for " + noShowFacilityName + ".");
    }
    if (form.has("open_play_date")) {
      const date = form.get("open_play_date");
      if (typeof date !== "string" || !validNoShowDate(date) || date > today) {
        throw new ImportInputError("Choose a completed open-play date in Pacific time.");
      }
      if (date === today && form.get("completed") !== "yes") {
        throw new ImportInputError("Confirm today’s open plays have ended before importing.");
      }
      if (files.length !== 1) throw new ImportInputError("Choose one CSV per upload.");
      const roster = await readRosterFile(files[0], 0);
      const { data, error } = await supabaseAdmin.rpc("import_open_play_no_show_date_roster", {
        import_facility: noShowFacilityId, recorded_by: user.id, roster_date: date,
        roster_file: roster.source_file, players: roster.players,
      });
      if (error) throw error;
      return NextResponse.json(data);
    }
    if (!files.length || files.length > noShowMaxFiles || [dates, times, names].some((fields) => fields.length !== files.length)
      || (ends.length !== 0 && ends.length !== files.length)) {
      throw new ImportInputError("Choose one to five CSV files and enter the session details for each.");
    }
    if (form.get("completed") !== "yes") throw new ImportInputError("Confirm that the sessions have ended before importing.");

    const imports = await Promise.all(files.map(async (file, index) => {
      const date = String(dates[index]);
      const time = String(times[index]);
      const sessionName = String(names[index]).trim();
      const end = String(ends[index] ?? "");
      const roster = await readRosterFile(file, index);
      if (!validNoShowDate(date) || date > today || !clock.test(time) || !sessionName || sessionName.length > 160) {
        throw new ImportInputError(roster.source_file + " needs a session name, a date on or after November 26, 2026, and a start time.");
      }
      if (end && (!clock.test(end) || end <= time)) {
        throw new ImportInputError(roster.source_file + " has an invalid scheduled end time.");
      }
      return {
        ...roster, session_date: date, session_time: time, session_end: end || null, session_name: sessionName, file_order: index,
      };
    }));

    const total = imports.reduce((count, roster) => count + roster.players.length, 0);
    if (total > 1000) throw new ImportInputError("Import up to 1,000 no-shows at a time.");
    const { data, error } = await supabaseAdmin.rpc("import_open_play_no_show_rosters", {
      import_facility: noShowFacilityId, recorded_by: user.id, rosters: imports,
    });
    if (error) throw error;

    return NextResponse.json(data);
  } catch (error) {
    if (error instanceof ImportInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Open-play no-show import failed");
    return NextResponse.json({ error: "Unable to import the rosters. Try again." }, { status: 500 });
  }
}
