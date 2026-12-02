export const EMAIL_TYPES = [
  { type: "welcome", day: 0, label: "Welcome" },
  { type: "day_2", day: 2, label: "Day 2 follow-up" },
  { type: "day_4", day: 4, label: "Day 4 engagement" },
  { type: "day_6", day: 6, label: "Day 6 membership opportunity" },
  { type: "day_9", day: 9, label: "Day 9 post-trial follow-up" },
] as const;

export type EmailType = (typeof EMAIL_TYPES)[number]["type"];
export type EmailCopy = { subject: string; body: string };
const VARIABLE = /\{\{(firstName|trialEndDate)\}\}/g;

export function isEmailType(value: string): value is EmailType {
  return EMAIL_TYPES.some(({ type }) => type === value);
}

export function validateEmailCopy({ subject, body }: EmailCopy) {
  if (!subject.trim() || subject.length > 180 || /[\r\n]/.test(subject)) {
    throw new Error("Enter a subject of 1–180 characters on one line.");
  }
  if (!body.trim() || body.length > 20_000) {
    throw new Error("Enter a message of 1–20,000 characters.");
  }
  if (/\{\{|\}\}/.test(`${subject}\n${body}`.replace(VARIABLE, ""))) {
    throw new Error("Use {{firstName}} or {{trialEndDate}} for personalization.");
  }
}

export function personalizeEmail(copy: EmailCopy, firstName: string, trialEndDate: string) {
  const values = { firstName: firstName.trim().replace(/[\r\n]+/g, " ") || "there", trialEndDate };
  const substitute = (value: string) =>
    value.replace(VARIABLE, (_, key: keyof typeof values) => values[key]);
  return { subject: substitute(copy.subject), body: substitute(copy.body) };
}

export const PACIFIC_ZONE = "America/Los_Angeles";
export function pacificDate(date: Date) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: PACIFIC_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}
