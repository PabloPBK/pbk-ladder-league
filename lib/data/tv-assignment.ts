export const circuitTvAssignments = {
  zz2: { mode: "zz2_circuit", label: "ZZ2 Tournament Circuit", path: "/tv/zz2-circuit" },
  milp: { mode: "milp_circuit", label: "PNW MiLP Circuit — Road to Regionals", path: "/tv/milp-circuit" },
  both: { mode: "circuit_rotation", label: "ZZ2 + MiLP Circuit Rotation", path: "/tv/circuit-rotation" },
} as const;

export type TvCircuit = Exclude<keyof typeof circuitTvAssignments, "both">;

export function circuitTvAssignment(mode: unknown) {
  return Object.values(circuitTvAssignments).find((assignment) => assignment.mode === mode);
}

export function isCircuitTvPath(path: string) {
  return Object.values(circuitTvAssignments).some((assignment) => assignment.path === path);
}

export const builtInTvAssignments = [
  { mode: "daily_schedule", label: "Daily Operations Schedule" },
  { mode: "dupr_season", label: "DUPR Season Standings" },
  { mode: "dupr_daily", label: "Daily DUPR Standings" },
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
