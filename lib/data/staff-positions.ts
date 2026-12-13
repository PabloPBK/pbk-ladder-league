export const staffPositions = [
  "Coaching Director",
  "Coach",
  "Front Desk",
  "General Manager",
  "Manager",
  "Staff Access",
] as const;

export function normalizedStaffPosition(value: string) {
  const position = value.trim();
  return /^front\s+desk(?:\s+(?:staff|only))?$/i.test(position) ? "Front Desk" : position;
}

export function isStaffPositionChoice(position: string) {
  return position === "" || staffPositions.some(value => value === position);
}
