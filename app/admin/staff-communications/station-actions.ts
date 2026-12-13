"use server";

import { revalidatePath } from "next/cache";
import { communicationsPath, isEmployeeId } from "@/lib/data/staff-communications";
import { lynnwoodStationEmail, stationPinPattern } from "@/lib/data/staff-message-station";
import { requireCommunicationsOwner } from "@/lib/server/communications-directory";
import { requireStaffUser } from "@/lib/server/require-auth";
import {
  lockStation, readStationMessage, readStationPending, readStationPin, stationAnnouncements, unlockStation,
} from "@/lib/server/staff-message-station";

type Status = { error?: string; message?: string };

async function stationActor() {
  const user = await requireStaffUser();
  if (user.email?.toLowerCase() !== lynnwoodStationEmail) throw new Error("Station access required.");
  return user.id;
}

export async function saveStationPin(_state: Status, form: FormData): Promise<Status> {
  const pin = form.get("pin");
  if (typeof pin !== "string" || !stationPinPattern.test(pin) || pin !== form.get("confirm_pin")) {
    return { error: "Enter the same six-digit PIN twice." };
  }
  try {
    const user = await requireStaffUser();
    if (!await readStationPin(user.id, pin)) return { error: "A personal Lynnwood staff account is required." };
    revalidatePath(communicationsPath);
    return { message: "Your front-desk PIN is saved." };
  } catch {
    return { error: "Unable to save your PIN. Try again." };
  }
}

export async function beginStationInbox(employee: string, pin: string) {
  if (!isEmployeeId(employee) || typeof pin !== "string" || !stationPinPattern.test(pin)) {
    return { error: "Enter your six-digit PIN." };
  }
  try {
    const actor = await stationActor();
    const token = await unlockStation(actor, employee, pin);
    if (!token) return { error: "Unable to unlock. Check your PIN. After several failed attempts, wait 15 minutes." };
    return { token, messages: await readStationPending(actor, token) };
  } catch {
    return { error: "The station could not open your inbox. Try again." };
  }
}

export async function openStationMessage(token: string, id: string, acknowledge = false) {
  if (typeof token !== "string" || !isEmployeeId(id)) return { error: "Message unavailable." };
  try {
    return await readStationMessage(await stationActor(), token, id, acknowledge === true);
  } catch {
    return { error: "Unable to open this message. Try again." };
  }
}

export async function endStationInbox(token: string) {
  try {
    if (typeof token === "string") await lockStation(await stationActor(), token);
  } catch {
    // The server session also expires automatically.
  }
}

export async function changeStationAnnouncement(_state: Status, form: FormData): Promise<Status> {
  try {
    const actor = await requireCommunicationsOwner();
    const retire = form.get("retire");
    if (isEmployeeId(retire)) {
      await stationAnnouncements(actor.id, { retire_id: retire });
    } else {
      const title = String(form.get("title") ?? "").trim();
      const body = String(form.get("body") ?? "").trim();
      const duration = form.get("duration");
      if (!title || title.length > 120 || !body || body.length > 1200 ||
          (duration !== "1" && duration !== "7" && duration !== "indefinite")) {
        return { error: "Enter a title, announcement, and display duration." };
      }
      await stationAnnouncements(actor.id, { title, body, display_days: duration === "indefinite" ? undefined : Number(duration) });
    }
    revalidatePath(communicationsPath);
    return { message: retire ? "Announcement removed." : "Announcement posted to the Lynnwood front desk." };
  } catch {
    return { error: "Unable to update the Lynnwood announcement board." };
  }
}
