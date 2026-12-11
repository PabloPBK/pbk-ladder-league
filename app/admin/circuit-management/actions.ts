"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { circuitDirectory, writeCircuit } from "@/lib/server/circuit";
import { circuitDuprId, initialCircuitReview, parseCircuitStandings, type CircuitReview } from "@/lib/data/circuit-import";
import { isUuid } from "@/lib/data/league-listings";

const root = "/admin/circuit-management";

function readId(form: FormData, name: string) {
  const value = form.get(name);
  if (typeof value !== "string" || !isUuid(value)) throw new Error("Choose a valid tournament or result.");
  return value;
}

function readRevision(form: FormData) {
  const value = String(form.get("revision") ?? "");
  if (!/^\d+$/.test(value)) throw new Error("Reload this page and try again.");
  return Number(value);
}

async function update(path: string, run: () => Promise<string | void>) {
  let destination = path;
  let error: string | undefined;
  try {
    destination = (await run()) || path;
    revalidatePath(root);
    if (destination !== root) revalidatePath(destination);
  } catch (reason) {
    error = reason instanceof Error ? reason.message : "The change could not be saved.";
    if (error === "AUTH_REQUIRED" || error === "STAFF_ACCESS_DENIED") error = "Staff permission is required.";
  }
  const query = new URLSearchParams(error ? { error: error.slice(0, 350) } : { saved: "1" });
  redirect(destination + "?" + query);
}

export async function designateCircuitTournament(form: FormData) {
  await update(root, async () => {
    await writeCircuit("designate", { tournament_id: readId(form, "tournament") });
  });
}

export async function uploadCircuitResults(form: FormData) {
  await update(root, async () => {
    const event = readId(form, "event");
    const file = form.get("csv");
    if (!(file instanceof File) || !file.size || file.size > 512000) throw new Error("Choose a standings CSV under 500 KB.");
    const csv = await file.text();
    const teams = parseCircuitStandings(csv);
    const ids = [...new Set(teams.flatMap((team) => team.players.map(({ dupr }) => dupr).filter(circuitDuprId)))];
    const players = await circuitDirectory({ p_dupr_ids: ids });
    const result = await writeCircuit("import", {
      event_id: event, filename: file.name.slice(0, 240), csv, teams, review: initialCircuitReview(teams, players),
    });
    if (result.import_id) return root + "/" + result.import_id;
  });
}

export async function saveCircuitReview(event: string, id: string, revision: number, review: CircuitReview) {
  if (!isUuid(event) || !isUuid(id) || !Number.isSafeInteger(revision)) throw new Error("Invalid draft.");
  await writeCircuit("review", { event_id: event, import_id: id, revision, review });
  revalidatePath(root + "/" + id);
}

export async function setCircuitPlayerGender(event: string, id: string, revision: number, player: string, gender: string | null) {
  if (![event, id, player].every(isUuid) || !Number.isSafeInteger(revision)) throw new Error("Invalid player.");
  await writeCircuit("gender", { event_id: event, import_id: id, revision, player_id: player, gender });
  revalidatePath(root + "/" + id);
}

export async function searchCircuitPlayers(search: string) {
  return circuitDirectory({ p_search: search.trim().slice(0, 120) });
}

export async function publishCircuitResults(form: FormData) {
  const id = form.get("import");
  const path = typeof id === "string" && isUuid(id) ? root + "/" + id : root;
  await update(path, async () => {
    await writeCircuit("publish", { event_id: readId(form, "event"), import_id: readId(form, "import"), revision: readRevision(form) });
  });
}

export async function saveCircuitContribution(form: FormData) {
  await update(root, async () => {
    const amount = String(form.get("amount") ?? "");
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(amount)) throw new Error("Enter a dollar amount with up to two decimal places.");
    const [whole, decimal = ""] = amount.split(".");
    await writeCircuit("contribution", {
      event_id: readId(form, "event"), revision: readRevision(form),
      cents: Number(whole) * 100 + Number(decimal.padEnd(2, "0")),
      notes: String(form.get("notes") ?? ""), status: form.get("status"),
    });
  });
}

export async function saveCircuitSettings(form: FormData) {
  await update(root, async () => {
    const keys = ["tie_breakers", "prize_distribution", "regional_qualification"];
    await writeCircuit("settings", { rules: Object.fromEntries(keys.map((key) => [key, String(form.get(key) ?? "").trim()])) });
  });
}
