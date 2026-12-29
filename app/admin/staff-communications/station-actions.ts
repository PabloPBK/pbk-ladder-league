"use server";

import { revalidatePath } from "next/cache";
import { communicationsPath, isEmployeeId } from "@/lib/data/staff-communications";
import { readBoardDisplayDays, readBoardUrgency, stationPinPattern } from "@/lib/data/staff-message-station";
import { requireStaffUser } from "@/lib/server/require-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  lockStation, readStationMessage, readStationPending, readStationPin, stationAnnouncements, unlockStation,
} from "@/lib/server/staff-message-station";

type Status = { error?: string; message?: string };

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
    const { id: actor } = await requireStaffUser();
    const token = await unlockStation(actor, employee, pin);
    if (!token) return { error: "Unable to unlock. Check your PIN. After several failed attempts, wait 15 minutes." };
    return { token, messages: await readStationPending(actor, token) };
  } catch {
    return { error: "The station could not open your inbox. Try again." };
  }
}

export async function openStationMessage(token: string, id: string, acknowledge = false, choice?: number) {
  if (typeof token !== "string" || !isEmployeeId(id) || (choice !== undefined && ![1, 2, 3].includes(choice))) return { error: "Message unavailable." };
  try {
    return await readStationMessage((await requireStaffUser()).id, token, id, acknowledge === true, choice);
  } catch {
    return { error: "Unable to open this message. Try again." };
  }
}

export async function endStationInbox(token: string) {
  try {
    if (typeof token === "string") await lockStation((await requireStaffUser()).id, token);
  } catch {
    // The server session also expires automatically.
  }
}

export async function changeStationAnnouncement(_state: Status, form: FormData): Promise<Status> {
  try {
    const actor = await requireStaffUser();
    const retire = form.get("retire");
    if (isEmployeeId(retire)) {
      await stationAnnouncements(actor.id, { retire_id: retire });
    } else {
      const title = String(form.get("title") ?? "").trim();
      const body = String(form.get("body") ?? "").trim();
      const duration = readBoardDisplayDays(form.get("duration"));
      if (!title || title.length > 120 || !body || body.length > 1200 || duration === undefined) {
        return { error: "Enter a title, announcement, and display duration." };
      }
      const urgency = readBoardUrgency(form.get("urgency") ?? "normal");
      if (!urgency) return { error: "Choose a valid urgency level." };
      await stationAnnouncements(actor.id, { title, body, display_days: duration ?? undefined, urgency });
    }
    revalidatePath(communicationsPath);
    return { message: retire ? "Announcement removed." : "Announcement posted to the Lynnwood front desk." };
  } catch {
    return { error: "Unable to update the Lynnwood announcement board." };
  }
}

export async function editBoardAnnouncement(_state: Status, form: FormData): Promise<Status> {
  const target = form.get("target");
  const revision = form.get("revision");
  const title = String(form.get("title") ?? "").trim();
  const body = String(form.get("body") ?? "").trim();
  const urgency = readBoardUrgency(form.get("urgency"));
  if (!isEmployeeId(target) || !isEmployeeId(revision) || !title || title.length > 120 ||
      !body || body.length > 1200 || !urgency) return { error: "Enter a valid title, announcement, and urgency." };
  try {
    const actor = await requireStaffUser();
    const { error } = await supabaseAdmin.rpc("edit_staff_board_announcement", {
      actor: actor.id, target, expected_revision: revision, new_title: title, new_body: body, new_urgency: urgency,
    });
    if (error?.code === "40001") return { error: "This announcement changed. Reload before editing again." };
    if (error) return { error: "Unable to edit this announcement." };
    revalidatePath(communicationsPath);
    return { message: "Announcement updated." };
  } catch {
    return { error: "Unable to edit this announcement." };
  }
}
