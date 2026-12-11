import qrcode from "qrcode-generator";
import type { TvCircuit } from "./tv-assignment";
import { tournamentHasEnded } from "./tournaments";
import { tournamentRegistration, type PublicTournament } from "../../zz2-site/lib/tournament-contract";

export const circuitTvUrls = {
  zz2: "https://zz2pickleball.com/tournaments/circuit",
  milp: "https://zz2pickleball.com/milp",
  moneyball: "https://zz2pickleball.com/moneyball",
} as const;
export const circuitTvRefreshSeconds = 24 * 60 * 60;
export const circuitTvRotationMs = 20_000;
export const circuitTvPageSize = 4;

type TournamentFields = Pick<PublicTournament,
  "id" | "name" | "start_date" | "end_date" | "is_zz2_circuit" | "is_milp" | "is_moneyball" |
  "logo_url" | "registration_url" | "registration_status" | "tournament_facilities">;

export type CircuitTvRecord = TournamentFields & {
  status: string;
  publish_zz2: boolean;
  archived_at: string | null;
};

export type CircuitTvEvent = Pick<TournamentFields,
  "id" | "name" | "start_date" | "end_date" | "logo_url" | "tournament_facilities"> & {
  registration: string | null;
};

export type CircuitTvSchedule = {
  circuit: TvCircuit;
  snapshot: { events: CircuitTvEvent[]; refreshedAt: number } | null;
  prize: string | null;
};

const matchesTvCircuit = {
  zz2: (row: CircuitTvRecord) => row.is_zz2_circuit && !row.is_milp,
  milp: (row: CircuitTvRecord) => row.is_milp,
  moneyball: (row: CircuitTvRecord) => row.is_moneyball,
} satisfies Record<TvCircuit, (row: CircuitTvRecord) => boolean>;

export function selectCircuitTvEvents(rows: CircuitTvRecord[], now: Date, circuit: TvCircuit): CircuitTvEvent[] {
  return rows.filter((row) =>
    row.status === "published" && row.publish_zz2 && row.archived_at === null &&
    matchesTvCircuit[circuit](row) &&
    !tournamentHasEnded(row, now)
  ).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name))
    .map(({ id, name, start_date, end_date, logo_url, tournament_facilities, ...row }) => ({
      id, name, start_date, end_date, logo_url, tournament_facilities,
      registration: tournamentRegistration(row).url,
    }));
}

export function circuitTvPages(events: CircuitTvEvent[], now: Date) {
  const available = events.filter((event) => !tournamentHasEnded(event, now));
  const pages: CircuitTvEvent[][] = [];
  for (let first = 0; first < available.length; first += circuitTvPageSize) {
    pages.push(available.slice(first, first + circuitTvPageSize));
  }
  return pages;
}

export function circuitTvPlaylist(schedules: CircuitTvSchedule[], now: Date) {
  const tracks = schedules.map((schedule) => {
    const pages = circuitTvPages(schedule.snapshot?.events ?? [], now);
    return (pages.length ? pages : [[]]).map((events, index) => ({ schedule, events, index }));
  });
  const pages = [];
  // Give every display a turn even when their schedules span different numbers of pages.
  for (let index = 0; index < Math.max(0, ...tracks.map((track) => track.length)); index++) {
    for (const track of tracks) pages.push(track[index % track.length]);
  }
  return pages;
}

export function circuitTvQr(value: string) {
  try {
    const qr = qrcode(0, "M");
    qr.addData(value);
    qr.make();
    const size = qr.getModuleCount();
    const quiet = 4;
    const commands: string[] = [];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        if (qr.isDark(row, col)) commands.push(`M${col + quiet} ${row + quiet}h1v1h-1z`);
      }
    }
    return { path: commands.join(""), size: size + quiet * 2 };
  } catch {
    return null;
  }
}
