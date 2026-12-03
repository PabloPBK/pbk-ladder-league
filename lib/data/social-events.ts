export const socialEventAdminPath = "/admin/events/social";
export const socialEventPublicPath = "/welcome/guest/events/social";

export const socialEventImageTypes = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
export const socialEventImageMaxBytes = 3 * 1024 * 1024;

export function socialEventImageUrl(id: string, staffPreview = false) {
  return `${socialEventPublicPath}/image/${id}${staffPreview ? "?preview=1" : ""}`;
}

export type SocialEvent = {
  id: string;
  title: string;
  event_date: string;
  start_time: string | null;
  location: string;
  description: string;
  registration_url: string;
  image_path: string | null;
  image_alt: string;
};

export type StaffSocialEvent = SocialEvent & { status: "draft" | "published"; updated_at: string };

export function socialEventDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

export function socialEventTime(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" }).format(new Date(`2000-01-01T${value.slice(0, 5)}:00Z`));
}

export function lynnwoodToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone: "America/Los_Angeles",
  }).format(now);
}

export function parseSocialEvent(form: FormData) {
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const title = field("title");
  const event_date = field("event_date");
  const start_time = field("start_time") || null;
  const location = field("location");
  const description = field("description");
  const registration_url = field("registration_url");
  const intent = field("intent");
  if (intent !== "draft" && intent !== "published") throw new Error("Choose Save Draft or Publish Event.");
  if (!title || title.length > 120 || !location || location.length > 160 || description.length > 2000) {
    throw new Error("Enter a title and location and keep the details within the field limits.");
  }
  const date = new Date(`${event_date}T00:00:00Z`);
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(event_date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== event_date) {
    throw new Error("Enter a valid event date.");
  }
  if (start_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(start_time)) throw new Error("Enter a valid Pacific start time.");
  if (registration_url) {
    const url = URL.canParse(registration_url) ? new URL(registration_url) : null;
    if (!url || url.protocol !== "https:" || url.username || url.password || registration_url.length > 2048) {
      throw new Error("Enter a valid HTTPS registration link.");
    }
  }
  return { title, event_date, start_time, location, description, registration_url, status: intent };
}
