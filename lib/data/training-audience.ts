import type { StaffFacility } from "./staff-facilities";

export const audiences = {
  individual: "Individuals",
  lynnwood: "Lynnwood",
  poulsbo: "Poulsbo",
  both: "Both locations",
} as const;
export type Audience = keyof typeof audiences;
export type Employee = {
  id: string;
  name: string;
  active: boolean;
  shared: boolean;
  facilities: StaffFacility[];
};

export function isAudience(value: unknown): value is Audience {
  return typeof value === "string" && Object.hasOwn(audiences, value);
}

export function inLocation(person: Employee, location: Audience) {
  if (location === "individual") return true;
  return (
    !person.shared &&
    person.facilities.some((code) => location === "both" || code === location)
  );
}

export function eligible(
  people: Employee[],
  location: Audience,
  assigned: string[] = [],
) {
  const existing = new Set(assigned);
  return people.filter(
    (person) =>
      person.active && !existing.has(person.id) && inLocation(person, location),
  );
}
