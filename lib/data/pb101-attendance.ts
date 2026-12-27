export const PB101_PROGRAMS = [
  { value: "beginner_pathway_open_play", label: "Beginner / Pathway Open Play" },
  { value: "guided_pb101_open_play", label: "Guided PB101+ Open Play" },
  { value: "pb101_skills_drills", label: "PB101+ Skills & Drills" },
  { value: "other", label: "Other Activity (Charge Required)" },
] as const;

export type PB101Program = (typeof PB101_PROGRAMS)[number]["value"];

export type PB101ActivityInput = {
  date: string;
  program: string;
  activityName?: string;
  chargeAmount?: number;
  paymentNotes?: string;
};

type PreparedActivity = {
  attendance_date: string;
  program: PB101Program;
  activity_name: string | null;
  attendance_status: "attended";
  is_included: boolean;
  charge_amount: number;
  payment_status: "not_required" | "unpaid";
  payment_notes: string | null;
};

export const MAX_PB101_ACTIVITIES = 50;

export function isPB101Program(value: string): value is PB101Program {
  return PB101_PROGRAMS.some((program) => program.value === value);
}

export function isPB101Date(value: string): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function pb101Today(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function pb101ActivityKey(date: string, program: string, name?: string | null): string {
  return JSON.stringify([date, program, program === "other" ? (name ?? "").trim().toLowerCase() : ""]);
}

/** Validate every entry before writing anything. Mirrors the existing unique attendance indexes. */
export function preparePB101Activities(
  activities: PB101ActivityInput[],
  guest: { trial_start_date: string; trial_end_date: string },
  today = pb101Today()
): { ok: true; records: PreparedActivity[] } | { ok: false; message: string } {
  if (!Array.isArray(activities) || activities.length === 0 || activities.length > MAX_PB101_ACTIVITIES) {
    return { ok: false, message: `Add between 1 and ${MAX_PB101_ACTIVITIES} activities.` };
  }

  const records: PreparedActivity[] = [];
  const keys = new Set<string>();
  for (const [index, activity] of activities.entries()) {
    const fail = (message: string) => ({ ok: false as const, message: `Activity ${index + 1}: ${message}` });
    if (!activity || !isPB101Date(activity.date) || activity.date > today ||
        activity.date < guest.trial_start_date || activity.date >= guest.trial_end_date) {
      return fail("Select a date within the guest's seven-day trial, no later than today.");
    }
    if (!isPB101Program(activity.program)) return fail("Select an activity.");
    const included = activity.program !== "other";
    const name = !included && typeof activity.activityName === "string" ? activity.activityName.trim() : null;
    if (!included && !name) return fail("Enter the name of the other activity.");
    const charge = included ? 0 : activity.chargeAmount;
    if (typeof charge !== "number" || !Number.isFinite(charge) || charge < 0 || charge > 10000) {
      return fail("Enter a valid charge amount between $0 and $10,000.");
    }
    const key = pb101ActivityKey(activity.date, activity.program, name);
    if (keys.has(key)) return fail("This activity is already in your list for this date.");
    keys.add(key);
    records.push({
      attendance_date: activity.date,
      program: activity.program,
      activity_name: name,
      attendance_status: "attended",
      is_included: included,
      charge_amount: charge,
      payment_status: included ? "not_required" : "unpaid",
      payment_notes: !included && typeof activity.paymentNotes === "string" ? activity.paymentNotes.trim() || null : null,
    });
  }
  return { ok: true, records };
}
