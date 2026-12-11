"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { circuitDirectory, writeCircuit } from "@/lib/server/circuit";
import { circuitPath, isCircuitId, circuitDuprId, initialCircuitReview, parseCircuitStandings, type CircuitId, type CircuitReview } from "@/lib/data/circuit-import";
import { isUuid } from "@/lib/data/league-listings";

import { combineZz2Results, parseZz2Csv } from "@/lib/data/zz2-circuit-import";
import { readZz2Workbook } from "@/lib/server/zz2-circuit-workbook";

const selectedCircuit = (form: FormData): CircuitId => form.get("circuit") === "zz2" ? "zz2" : "milp";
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
  const circuit = selectedCircuit(form);
  await update(circuitPath(circuit), async () => {
    await writeCircuit("designate", { circuit, tournament_id: readId(form, "tournament") });
  });
}

async function readReport(file: File, circuit: CircuitId) {
  if (/\.xlsx$/i.test(file.name)) {
    if (circuit !== "zz2") throw new Error("Use the MiLP standings CSV for this circuit.");
    if (file.size > 340000) throw new Error("Choose an Excel report under 340 KB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    return { teams: await readZz2Workbook(bytes), original: "xlsx:" + bytes.toString("base64") };
  }
  if (!/\.csv$/i.test(file.name) || file.size > 512000) throw new Error("Choose a CSV report under 500 KB.");
  const original = await file.text();
  return { teams: circuit === "zz2" ? parseZz2Csv(original) : parseCircuitStandings(original), original };
}

export async function uploadCircuitResults(form: FormData) {
  const circuit = selectedCircuit(form);
  await update(circuitPath(circuit), async () => {
    const event = readId(form, "event");
    const file = form.get("csv");
    if (!(file instanceof File) || !file.size || file.size > 512000) throw new Error("Choose a standings report under 500 KB.");
    const primary = await readReport(file, circuit);
    let { teams, original: csv } = primary;
    const supplemental = form.get("supplement");
    if (circuit === "zz2" && supplemental instanceof File && supplemental.size) {
      const supplement = await readReport(supplemental, circuit);
      teams = combineZz2Results(teams, supplement.teams);
      csv = JSON.stringify({
        primary: { filename: file.name, data: primary.original },
        supplemental: { filename: supplemental.name, data: supplement.original },
      });
    }
    if (Buffer.byteLength(csv) > 512000) throw new Error("The combined reports must fit within 500 KB.");
    const ids = [...new Set(teams.flatMap((team) => team.players.map(({ dupr }) => dupr).filter(circuitDuprId)))];
    const players = await circuitDirectory({ p_dupr_ids: ids });
    const result = await writeCircuit("import", {
      circuit, event_id: event, filename: file.name.slice(0, 240), csv, teams, review: initialCircuitReview(teams, players),
    });
    if (result.import_id) return root + "/" + result.import_id;
  });
}

export async function saveCircuitReview(circuit: CircuitId, event: string, id: string, revision: number, review: CircuitReview) {
  if (!isCircuitId(circuit) || !isUuid(event) || !isUuid(id) || !Number.isSafeInteger(revision)) throw new Error("Invalid draft.");
  await writeCircuit("review", { circuit, event_id: event, import_id: id, revision, review });
  revalidatePath(root + "/" + id);
}

export async function setCircuitPlayerGender(circuit: CircuitId, event: string, id: string, revision: number, player: string, gender: string | null) {
  if (!isCircuitId(circuit) || ![event, id, player].every(isUuid) || !Number.isSafeInteger(revision)) throw new Error("Invalid player.");
  await writeCircuit("gender", { circuit, event_id: event, import_id: id, revision, player_id: player, gender });
  revalidatePath(root + "/" + id);
}

export async function searchCircuitPlayers(search: string) {
  return circuitDirectory({ p_search: search.trim().slice(0, 120) });
}

export async function publishCircuitResults(form: FormData) {
  const circuit = selectedCircuit(form);
  const id = form.get("import");
  const path = typeof id === "string" && isUuid(id) ? root + "/" + id : root;
  await update(path, async () => {
    await writeCircuit("publish", { circuit, event_id: readId(form, "event"), import_id: readId(form, "import"), revision: readRevision(form) });
    updateTag("circuit-standings-" + circuit);
  });
}

export async function saveCircuitContribution(form: FormData) {
  const circuit = selectedCircuit(form);
  await update(circuitPath(circuit), async () => {
    const amount = String(form.get("amount") ?? "");
    if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(amount)) throw new Error("Enter a dollar amount with up to two decimal places.");
    const [whole, decimal = ""] = amount.split(".");
    await writeCircuit("contribution", {
      circuit, event_id: readId(form, "event"), revision: readRevision(form),
      cents: Number(whole) * 100 + Number(decimal.padEnd(2, "0")),
      notes: String(form.get("notes") ?? ""), status: form.get("status"),
    });
    updateTag("circuit-standings-" + circuit);
  });
}

export async function saveCircuitSettings(form: FormData) {
  const circuit = selectedCircuit(form);
  await update(circuitPath(circuit), async () => {
    const keys = ["tie_breakers", "prize_distribution", "regional_qualification"];
    await writeCircuit("settings", { circuit, rules: Object.fromEntries(keys.map((key) => [key, String(form.get(key) ?? "").trim()])) });
  });
}
