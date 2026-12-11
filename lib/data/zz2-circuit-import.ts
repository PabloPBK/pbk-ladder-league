import { circuitDate, divisionKey, type CircuitFormat, type CircuitTeam } from "./circuit-import";
import { parsePodPlayCsvTable } from "./podplayRoster";

const key = (value: string) => value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");

function formatOf(value: string): CircuitFormat | null {
  const format = key(value);
  if (format.includes("mixed")) return "Mixed Doubles";
  if (/^(?:men|women)|gender/.test(format)) return "Gender Doubles";
  return null;
}

function isExcluded(value: string) {
  return /singles|\bmilp\b|\bv[34]\b|\b[34]\s*(?:v|vs)\s*[34]\b/i.test(value);
}

function verifyTeams(teams: CircuitTeam[]) {
  if (!teams.length || teams.length > 500) throw new Error("Import between 1 and 500 eligible doubles teams.");
  const seen = new Set<string>();
  for (const team of teams) {
    const identity = JSON.stringify([divisionKey(team.division), divisionKey(team.team)]);
    if (seen.has(identity)) throw new Error("Duplicate team in " + team.division + ": " + team.team + ".");
    seen.add(identity);
  }
  return teams;
}

export function isZz2ResultsHeader(row: string[]) {
  const fields = row.map(key);
  return fields.includes("eventtitle") && fields.includes("goldteamfirstname") ||
    fields.includes("player1name") && fields.includes("teamname") &&
    fields.some((field) => ["division", "event", "eventtitle"].includes(field));
}

export function parseZz2Results(rows: string[][]): CircuitTeam[] {
  const headerAt = rows.findIndex(isZz2ResultsHeader);
  if (headerAt < 0) throw new Error("Choose a Medal Results, Final Standings, or tabular roster report. Registration and order sheets contain no standings.");
  const headers = rows[headerAt].map(key);
  const records = rows.slice(headerAt + 1).filter((row) => row.some((value) => value.trim()));
  const get = (row: string[], ...fields: string[]) =>
    fields.map((field) => row[headers.indexOf(field)]?.trim() ?? "").find(Boolean) ?? "";

  if (headers.includes("goldteamfirstname")) {
    const grouped = new Map<string, CircuitTeam>();
    for (const row of records) {
      const division = get(row, "eventtitle");
      const bracket = get(row, "brackettype");
      if (!division || isExcluded(division + " " + bracket) || /^(true|yes|1)$/i.test(get(row, "isadditionalmedal"))) continue;
      ["gold", "silver", "bronze"].forEach((medal, index) => {
        const name = [get(row, medal + "teamfirstname"), get(row, medal + "teamlastname")].filter(Boolean).join(" ");
        if (!name) return;
        const place = index + 1;
        const id = JSON.stringify([divisionKey(division), place]);
        const team = grouped.get(id) ?? { division, date: null, team: ["Gold", "Silver", "Bronze"][index] + " team", place,
          format: formatOf(bracket || division), partial: true, players: [] };
        // The provider's UserID is a registration-platform identifier, never a DUPR ID.
        team.players.push({ name, dupr: get(row, medal + "teamduprid").toUpperCase() });
        grouped.set(id, team);
      });
    }
    const teams = [...grouped.values()];
    if (teams.some((team) => team.players.length !== 2)) throw new Error("The medal report must identify two partners for each listed medal team. Use full standings for tied or incomplete medal rows.");
    return verifyTeams(teams);
  }

  return verifyTeams(records.flatMap((row) => {
    const division = get(row, "division", "event", "eventtitle").replace(/^Division\s*:\s*/i, "");
    const team = get(row, "teamname");
    if (!division || !team || isExcluded(division)) return [];
    const placement = get(row, "placement", "place", "rank", "finalrank", "finalplacement", "finalstanding");
    const found = /^(?:T[- ]?)?(\d+)(?:st|nd|rd|th)?(?:\s+place)?$/i.exec(placement);
    const place = found ? Number(found[1]) : 0;
    if (placement && (!place || place > 500)) throw new Error("Invalid placement in " + division + " for " + team + ".");
    const players = [1, 2, 3, 4, 5, 6].flatMap((slot) => {
      const name = get(row, "player" + slot + "name");
      return name ? [{ name, dupr: get(row, "player" + slot + "duprid").toUpperCase() }] : [];
    });
    if (players.length !== 2) return []; // The report can contain team events and singles alongside doubles.
    const date = get(row, "dateofevent", "eventdate", "date");
    return [{ division, date: date ? circuitDate(date) : null, team, place, format: formatOf(division), players, partial: true }];
  }));
}

export function parseZz2Csv(value: string) {
  return parseZz2Results(parsePodPlayCsvTable(value, { strict: true }));
}

export function combineZz2Results(primary: CircuitTeam[], supplemental: CircuitTeam[]) {
  const partners = (team: CircuitTeam) => team.players.map((p) => divisionKey(p.name)).sort().join("|");
  const keyFor = (team: CircuitTeam) => JSON.stringify([divisionKey(team.division), partners(team)]);
  const updated = new Map(supplemental.map((team) => [keyFor(team), team]));
  if (updated.size !== supplemental.length || new Set(primary.map(keyFor)).size !== primary.length) {
    throw new Error("Resolve duplicate team rosters in the reports before combining them.");
  }
  const combined = primary.map((team) => {
    const supplement = updated.get(keyFor(team));
    if (!supplement) return team;
    updated.delete(keyFor(team));
    if (team.place && supplement.place && team.place !== supplement.place) {
      throw new Error("The reports disagree on a placement in " + team.division + ".");
    }
    return { ...supplement, date: supplement.date ?? team.date, place: supplement.place || team.place,
      format: supplement.format ?? team.format };
  });
  return verifyTeams([...combined, ...updated.values()]);
}
