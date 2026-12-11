import {
  isTournamentRegistrationStatus,
  tournamentDefaultTimeZone,
  tournamentRegistrationUrl,
} from "@/zz2-site/lib/tournament-contract";
import { isUuid, publicWebUrl } from "@/zz2-site/lib/league-contract";

type DatedTournament = {
  status: string;
  facility_id?: string | null;
  archived_at?: string | null;
  end_date: string;
  tournament_facilities: { time_zone?: string | null } | null;
};

export function isTournamentTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value.includes("/") || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function localDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

export function tournamentHasEnded(
  event: Pick<DatedTournament, "end_date" | "tournament_facilities">,
  now = new Date(),
) {
  const recordedZone = event.tournament_facilities?.time_zone;
  const zone = isTournamentTimeZone(recordedZone) ? recordedZone : tournamentDefaultTimeZone;
  return event.end_date < localDate(now, zone);
}

export const tournamentClassifications = {
  all: "All",
  regular: "Regular",
  circuit: "ZZ2 Circuit",
  milp: "MiLP",
  moneyball: "MoneyBall",
} as const;
export type TournamentClassification = keyof typeof tournamentClassifications;

export function matchesTournamentClassification(
  event: { is_zz2_circuit: boolean; is_milp: boolean; is_moneyball: boolean },
  classification: TournamentClassification,
) {
  switch (classification) {
    case "circuit": return event.is_zz2_circuit;
    case "milp": return event.is_milp;
    case "moneyball": return event.is_moneyball;
    case "regular": return !event.is_zz2_circuit && !event.is_milp && !event.is_moneyball;
    default: return true;
  }
}

export function circuitScheduleByYear(
  rows: {
    is_zz2_circuit: boolean;
    start_date: string;
    facility_id: string | null;
    status: string;
    archived_at: string | null;
  }[],
  facilityId: string,
) {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (row.archived_at || (facilityId && row.facility_id !== facilityId)) continue;
    if (row.status !== "draft" && row.status !== "published") continue;
    const year = row.start_date.slice(0, 4);
    totals.set(year, (totals.get(year) ?? 0) + Number(row.is_zz2_circuit === true));
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function tournamentGroups<T extends DatedTournament>(rows: T[], facilityId: string, now = new Date()) {
  const visible = facilityId ? rows.filter((row) => row.facility_id === facilityId) : rows;
  const groups = { drafts: [] as T[], upcoming: [] as T[], published: [] as T[], past: [] as T[], archived: [] as T[] };
  for (const row of visible) {
    if (row.archived_at) {
      groups.archived.push(row);
      continue;
    }
    if (row.status === "draft") {
      groups.drafts.push(row);
      continue;
    }
    if (row.status === "published") groups.published.push(row);
    const isHistorical = row.status === "completed" || row.status === "cancelled" || tournamentHasEnded(row, now);
    groups[isHistorical ? "past" : "upcoming"].push(row);
  }
  return groups;
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value && !value.startsWith("0000");
}

export function readTournamentForm(body: unknown, previousRegistrationStatus: unknown = "coming_soon") {
  const values = body && typeof body === "object" ? body as Record<string, unknown> : {};
  const text = (field: string) => typeof values[field] === "string" ? values[field].trim() : "";
  const name = text("name");
  const facility_id = text("facility_id");
  const start_date = text("start_date");
  const end_date = text("end_date");
  if (!name || name.length > 200 || !isUuid(facility_id)) {
    return { error: "Enter a tournament name and choose a valid host facility." } as const;
  }
  if (!validDate(start_date) || !validDate(end_date) || end_date < start_date) {
    return { error: "Please provide valid tournament dates." } as const;
  }

  const registration_status = values.registration_status ?? previousRegistrationStatus;
  if (!isTournamentRegistrationStatus(registration_status)) return { error: "Choose a valid registration status." } as const;
  const url = text("registration_url");
  const registration_url = url.length <= 2048 ? tournamentRegistrationUrl(url) : null;
  if (registration_status === "open" && !registration_url) {
    return { error: "Add a valid HTTP or HTTPS registration URL to open registration." } as const;
  }
  if (url && !registration_url) return { error: "Enter a valid registration URL or leave it empty." } as const;

  if (values.is_milp !== undefined && typeof values.is_milp !== "boolean") {
    return { error: "Choose a valid MiLP selection." } as const;
  }

  if (values.is_zz2_circuit !== undefined && typeof values.is_zz2_circuit !== "boolean") {
    return { error: "Choose a valid ZZ2 Tournament Circuit selection." } as const;
  }

  if (values.is_moneyball !== undefined && typeof values.is_moneyball !== "boolean") {
    return { error: "Choose a valid MoneyBall selection." } as const;
  }

  const image = text("logo_url");
  const logo_url = publicWebUrl(image);
  if (image && !logo_url) return { error: "Enter a valid logo image URL." } as const;

  return { values: {
    name, facility_id, start_date, end_date, registration_status, registration_url, logo_url,
    ...(values.is_milp === undefined ? {} : { is_milp: values.is_milp }),
    ...(values.is_zz2_circuit === undefined ? {} : { is_zz2_circuit: values.is_zz2_circuit }),
    ...(values.is_moneyball === undefined ? {} : { is_moneyball: values.is_moneyball }),
    description: text("description"), registration_platform: text("registration_platform"),
  } } as const;
}
