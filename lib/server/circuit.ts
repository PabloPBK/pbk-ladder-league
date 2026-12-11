import "server-only";
import { staffTournamentClient } from "@/lib/server/staff-tournament-client";
import { supabaseAdmin } from "@/lib/supabase-admin";
import type { CircuitPlayer, CircuitReview, CircuitTeam } from "@/lib/data/circuit-import";
import type { CircuitStandings } from "@/zz2-site/lib/circuit-standings";

type ImportSummary = { id: string; filename: string; status: "draft" | "published" | "superseded"; created_at: string; published_at: string | null };
type Contribution = { cents: number; notes: string | null; status: "pending" | "approved"; revision: number; recorded_by: string; recorded_at: string; modified_by: string; modified_at: string };
type CircuitActivity = { id: number; action: string; created_at: string; actor_id: string; detail: Record<string, unknown> };
export type CircuitTournament = { id: string; name: string; date: string; status: string; event_id: string | null; eligible: boolean; imports: ImportSummary[]; contribution: Contribution | null; activity: CircuitActivity[] | null };
type StaffCircuitHub = {
  can_manage: boolean; can_operate: boolean; is_owner: boolean;
  season: { season: number; starting_cents: number; proposed_rules: Record<string, string> | null };
  tournaments: CircuitTournament[]; projected_cents: number | null;
};
type StaffCircuitImport = {
  id: string; event_id: string; name: string; date: string; filename: string;
  status: ImportSummary["status"]; revision: number; teams: CircuitTeam[]; review: CircuitReview;
  players: CircuitPlayer[]; can_operate: boolean; can_manage: boolean;
  published_results: { player_name: string; division: string; place: number; points: number; counted: boolean; gender: string }[] | null;
  original_csv: string;
};

export async function circuitDirectory(args: { p_dupr_ids?: string[]; p_search?: string }) {
  const db = await staffTournamentClient("operate", { requireStaffSession: true });
  const { data, error } = await db.rpc("circuit_directory", args);
  if (error) throw new Error(error.message);
  return (data ?? []) as CircuitPlayer[];
}

export async function readCircuitHub() {
  const db = await staffTournamentClient("view", { requireStaffSession: true });
  const { data, error } = await db.rpc("circuit_staff_data");
  if (error) throw new Error(error.message);
  return data as StaffCircuitHub;
}

export async function readCircuitImport(id: string) {
  const db = await staffTournamentClient("view", { requireStaffSession: true });
  const { data, error } = await db.rpc("circuit_staff_data", { p_import: id });
  if (error) throw new Error(error.message);
  return data as StaffCircuitImport | null;
}

export async function writeCircuit(command: string, fields: Record<string, unknown>) {
  const level = ["designate", "publish", "contribution", "settings"].includes(command) ? "manage" : "operate";
  const db = await staffTournamentClient(level, { requireStaffSession: true });
  const { data, error } = await db.rpc("circuit_write", { p_command: command, p_data: fields });
  if (error) throw new Error(error.message);
  return data as { import_id?: string };
}

export async function publicMilpStandings() {
  const { data, error } = await supabaseAdmin.rpc("circuit_public_milp");
  if (error || !data) throw new Error(error?.message ?? "MiLP season unavailable.");
  return data as CircuitStandings;
}
