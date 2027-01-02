export const circuitTvAssignments = {
  zz2: { mode: "zz2_circuit", label: "ZZ2 Tournament Circuit", path: "/tv/zz2-circuit", sources: ["zz2"] },
  milp: { mode: "milp_circuit", label: "PNW MiLP Circuit — Road to Regionals", path: "/tv/milp-circuit", sources: ["milp"] },
  moneyball: { mode: "moneyball_events", label: "MoneyBall Events", path: "/tv/moneyball", sources: ["moneyball"] },
  both: { mode: "circuit_rotation", label: "ZZ2 + MiLP Circuit Rotation", path: "/tv/circuit-rotation", sources: ["zz2", "milp"] },
  all: { mode: "all_tournament_rotation", label: "MoneyBall + ZZ2 + MiLP Rotation", path: "/tv/tournament-rotation", sources: ["moneyball", "zz2", "milp"] },
} as const;

export type TvCircuit = (typeof circuitTvAssignments)[keyof typeof circuitTvAssignments]["sources"][number];

export function isTvCircuit(value: unknown): value is TvCircuit {
  return value === "zz2" || value === "milp" || value === "moneyball";
}

export function tvModesShowing(circuit: TvCircuit) {
  return Object.values(circuitTvAssignments)
    .filter(({ sources }) => sources.some(source => source === circuit))
    .map(({ mode }) => mode);
}

export function circuitTvAssignment(mode: unknown) {
  return Object.values(circuitTvAssignments).find((assignment) => assignment.mode === mode);
}

// Older TV pages only know how to open a session iframe. Give them an
// allowlisted alias for the assigned display until they reload the player.
export function legacyCircuitTvSessionId(mode: string, updatedAt: string | null) {
  const revision = updatedAt ? Date.parse(updatedAt) : 0;
  return `tournament-display-${mode}--${Number.isFinite(revision) ? revision : 0}`;
}

export function circuitTvFromLegacySession(id: string) {
  const match = /^tournament-display-([a-z_]+)--\d{1,16}$/.exec(id);
  return match ? circuitTvAssignment(match[1]) : undefined;
}

export function isCircuitTvPath(path: string) {
  return Object.values(circuitTvAssignments).some((assignment) => assignment.path === path);
}

export const builtInTvAssignments = [
  { mode: "daily_schedule", label: "Daily Operations Schedule" },
  { mode: "dupr_season", label: "DUPR Season Standings" },
  { mode: "dupr_daily", label: "Daily DUPR Standings" },
  { mode: "moneyball_live", label: "Live Money Ball – Event Room" },
  ...Object.values(circuitTvAssignments),
] as const;

export function builtInTvMode(value: unknown) {
  return builtInTvAssignments.find(({ mode }) => mode === value)?.mode ?? null;
}

export function tvAssignmentValue(mode: string) {
  return `__${mode}__`;
}

export function savedTvAssignment(screen: {
  display_mode: string | null;
  presentation_id: string | null;
}) {
  const assignment = builtInTvAssignments.find(({ mode }) => mode === screen.display_mode);
  return assignment ? tvAssignmentValue(assignment.mode) : screen.presentation_id ?? "";
}

// Existing live assignments store a bare event ID and rotate through all views.
export function moneyBallAssignment(value: unknown) {
  const content = typeof value === "string" ? value : "";
  const standingsOnly = content.startsWith("standings:");
  return { eventId: standingsOnly ? content.slice("standings:".length) : content, standingsOnly };
}

export function moneyBallContent(eventId: string, standingsOnly: boolean) {
  return standingsOnly && eventId ? "standings:" + eventId : eventId;
}
