export const builtInTvAssignments = [
  { mode: "daily_schedule", label: "Daily Operations Schedule" },
  { mode: "dupr_season", label: "DUPR Season Standings" },
  { mode: "dupr_daily", label: "Daily DUPR Standings" },
] as const;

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
