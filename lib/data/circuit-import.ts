import { parsePodPlayCsvTable } from "./podplayRoster";

export const circuitFormats = ["v3 Mixed", "v3 Genders", "v4"] as const;
export const zz2Formats = ["Gender Doubles", "Mixed Doubles"] as const;
export type CircuitFormat = typeof circuitFormats[number] | typeof zz2Formats[number];
export type CircuitId = "milp" | "zz2";
export const isCircuitId = (value: unknown): value is CircuitId => value === "milp" || value === "zz2";
export const circuitPath = (circuit: CircuitId) => "/admin/circuit-management/" + circuit;
export type CircuitGender = "men" | "women";

export type CircuitTeam = {
  division: string;
  date: string | null;
  partial?: boolean;
  team: string;
  place: number;
  format: CircuitFormat | null;
  players: { name: string; dupr: string }[];
};

export type CircuitReview = Record<string, {
  format: CircuitFormat | null;
  participated: boolean | null;
  place?: number;
  complete?: boolean;
  players: (string | null)[];
}>;

export type CircuitPlayer = { id: string; name: string; dupr_id: string | null; circuit_gender: CircuitGender | null };

export const circuitDuprId = (id: string) => /^[A-Z0-9]{6}$/.test(id.trim().toUpperCase());
export const divisionKey = (value: string) => value.trim().toLowerCase();

export function circuitDate(raw: string) {
  const value = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + "T00:00:00Z");
    if (!Number.isNaN(+date) && date.toISOString().slice(0, 10) === value) return value;
  }
  const match = /^([A-Za-z]{3,9})\s+(\d{1,2})[;,]?\s+(\d{4})$/.exec(value);
  if (match) {
    const [, month, day, year] = match;
    const months = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
    const index = months.findIndex((name) => name === month.toLowerCase() || name.slice(0, 3) === month.toLowerCase());
    const date = new Date(Date.UTC(Number(year), index, Number(day)));
    if (index >= 0 && date.getUTCDate() === Number(day) && date.getUTCMonth() === index) return date.toISOString().slice(0, 10);
  }
  throw new Error("The event date is invalid.");
}

export function parseCircuitStandings(csv: string): CircuitTeam[] {
  const [columns, ...rows] = parsePodPlayCsvTable(csv, { strict: true });
  const headers = columns?.map((column) => column.trim().toLowerCase()) ?? [];
  const names = ["event", "date of event", "placement", "team name", "player 1 name"];
  if (names.some((header) => !headers.includes(header)) || headers.length !== new Set(headers).size) {
    throw new Error("Upload the Team Event Final Standings CSV with its original headers.");
  }
  if (!rows.length || rows.length > 500) throw new Error("The CSV must contain between 1 and 500 teams.");
  const distinctTeams = new Set<string>();
  return rows.map((cells, index) => {
    const get = (column: string) => cells[headers.indexOf(column)]?.trim() ?? "";
    const division = get("event");
    const team = get("team name");
    const place = /^(?:T[- ]?)?(\d+)(?:st|nd|rd|th)?(?:\s+place)?$/i.exec(get("placement"));
    const players: CircuitTeam["players"] = [];
    for (let slot = 1; slot <= 6; slot++) {
      const name = get("player " + slot + " name");
      const dupr = get("player " + slot + " dupr id").toUpperCase();
      if (dupr && !name) throw new Error("Row " + (index + 2) + " has a DUPR ID without a player name.");
      if (name) players.push({ name, dupr });
    }
    if (!division || !team || !place || +place[1] < 1 || +place[1] > 500 || !players.length) {
      throw new Error("Row " + (index + 2) + " requires a division, team, final placement and at least one player.");
    }
    const key = JSON.stringify([divisionKey(division), divisionKey(team)]);
    if (distinctTeams.has(key)) throw new Error("Duplicate team result in " + division + ": " + team + ".");
    distinctTeams.add(key);
    const format = /\bv4\b/i.test(division) ? "v4" : /\bv3\b/i.test(division)
      ? /\bmixed\b/i.test(division) ? "v3 Mixed" : /\b(?:men|women|genders?)\b/i.test(division) ? "v3 Genders" : null
      : null;
    return { division, date: circuitDate(get("date of event")), team, place: +place[1], format, players };
  });
}

export function conflictingCircuitDuprIds(teams: CircuitTeam[]) {
  const namesById = new Map<string, string>();
  const conflicts = new Set<string>();
  for (const player of teams.flatMap((team) => team.players)) {
    if (!circuitDuprId(player.dupr)) continue;
    const name = player.name.toLowerCase().normalize("NFKC").replace(/\s+/g, " ");
    const existing = namesById.get(player.dupr);
    if (existing && existing !== name) conflicts.add(player.dupr);
    namesById.set(player.dupr, name);
  }
  return conflicts;
}

export function initialCircuitReview(teams: CircuitTeam[], directory: CircuitPlayer[]): CircuitReview {
  const conflicts = conflictingCircuitDuprIds(teams);
  const matches = new Map<string, string | null>();
  for (const player of directory) {
    const key = player.dupr_id?.trim().toUpperCase();
    if (key) matches.set(key, matches.has(key) ? null : player.id);
  }
  return Object.fromEntries(teams.map((team, index) => [index, {
    format: team.format,
    participated: null,
    players: team.players.map(({ dupr }) => circuitDuprId(dupr) && !conflicts.has(dupr) ? matches.get(dupr) ?? null : null),
  }]));
}

export function milpPoints(place: number, teams: number, participated: boolean) {
  if (!participated) return 0;
  return 100 + (teams < 4 ? 0 : ([150, 100, 75, 50, 25, 25, 25, 25][place - 1] ?? 0));
}

export function previewCircuitTeams(teams: CircuitTeam[], review: CircuitReview, circuit: CircuitId = "milp") {
  const sizes = new Map<string, number>();
  teams.forEach((team, index) => {
    const key = divisionKey(team.division);
    if (review[index]?.participated) sizes.set(key, (sizes.get(key) ?? 0) + 1);
  });

  const results = teams.flatMap((team, index) => {
    const decision = review[index];
    if (!decision?.participated) return [];
    const place = circuit === "zz2" ? decision.place ?? team.place : team.place;
    if (!place || (circuit === "zz2" && !decision.format)) return [];
    const points = milpPoints(place, sizes.get(divisionKey(team.division)) ?? 0, true);
    return decision.players.flatMap((player, slot) => player ? [{ player, index, slot, place, points, counted: false, duplicate: false }] : []);
  }).sort((a, b) => b.points - a.points || a.place - b.place || a.index - b.index || a.slot - b.slot);

  const seen = new Set<string>();
  const divisions = new Map<string, typeof results>();
  for (const result of results) {
    const bucket = circuit === "zz2" ? result.player + ":" + review[result.index].format : result.player;
    result.counted = !seen.has(bucket);
    seen.add(bucket);
    const key = JSON.stringify([result.player, divisionKey(teams[result.index].division)]);
    const group = divisions.get(key) ?? [];
    group.push(result);
    divisions.set(key, group);
  }
  for (const rows of divisions.values()) {
    if (rows.length > 1) rows.forEach((row) => { row.duplicate = true; });
  }
  return { sizes, results };
}
