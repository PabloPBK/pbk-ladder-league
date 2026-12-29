import "server-only";

import type { BoardAcknowledgmentAlert, BoardUrgency, ManagedStationAnnouncement, StationBroadcast, StationHome, StationPendingMessage } from "@/lib/data/staff-message-station";
import type { StaffInboxMessage } from "@/lib/data/staff-messaging";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { verify } from "./staff-messaging-query";

export async function readStationHome(actor: string) {
  return verify(await supabaseAdmin.rpc("staff_message_station_home", { actor })) as StationHome | null;
}

export async function readStationBroadcasts(actor: string) {
  return verify(await supabaseAdmin.rpc("staff_message_station_broadcasts", { actor })) as StationBroadcast[];
}

export async function readBoardAcknowledgments(actor: string) {
  return verify(await supabaseAdmin.rpc("staff_message_board_acknowledgments", { actor })) as BoardAcknowledgmentAlert | null;
}

export async function readStationPin(actor: string, newPin?: string) {
  return verify(await supabaseAdmin.rpc("staff_message_station_pin", { actor, new_pin: newPin })) as { configured: boolean } | null;
}

export async function unlockStation(actor: string, employee: string, pin: string) {
  return verify(await supabaseAdmin.rpc("staff_message_station_unlock", { actor, employee, pin })) as string | null;
}

export async function lockStation(actor: string, token: string) {
  verify(await supabaseAdmin.rpc("staff_message_station_session", {
    actor, session_token: token, lock_session: true,
  }));
}

export async function readStationPending(actor: string, token: string) {
  return verify(await supabaseAdmin.rpc("staff_message_station_pending", {
    actor, session_token: token,
  })) as StationPendingMessage[];
}

export async function readStationMessage(actor: string, token: string, id: string, acknowledge: boolean, choice?: number) {
  return verify(await supabaseAdmin.rpc("staff_message_station_message_with_response", {
    actor, session_token: token, message: id, acknowledge, choice: choice ?? null,
  })) as { locked?: boolean; error?: string; message?: StaffInboxMessage; messages?: StationPendingMessage[] };
}

export async function stationAnnouncements(actor: string, change?: {
  title?: string; body?: string; display_days?: number; retire_id?: string; urgency?: BoardUrgency;
}) {
  const result = change?.urgency
    ? await supabaseAdmin.rpc("staff_message_station_announcement_with_urgency", {
      actor, title: change.title, body: change.body, display_days: change.display_days ?? null,
      retire_id: null, urgency_level: change.urgency,
    })
    : await supabaseAdmin.rpc("staff_message_station_announcement", { actor, ...change });
  return verify(result) as ManagedStationAnnouncement[];
}
