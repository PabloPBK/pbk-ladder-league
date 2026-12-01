"use client";

import { useState } from "react";
import {
  downloadReport, downloadReportFile, openReportWindow, printReport, sessionReport,
  type BackupPlayer, type SessionSnapshot,
} from "@/lib/data/session-report";

import { getEventRound } from "@/lib/data/currentRound";

type Format = "print" | "html" | "csv" | "pdf";
type Props = {
  eventId?: string;
  leagueName: string;
  seasonName: string;
  date: string;
  sessionNumber: number;
  note: string;
  currentRound?: number;
  completed?: boolean;
  hasSavedRound?: boolean;
  loadingRound?: boolean;
  roster?: BackupPlayer[];
  courtOrder?: BackupPlayer[];
};

const options: { format: Format; label: string }[] = [
  { format: "print", label: "Print / Save PDF" },
  { format: "pdf", label: "Download PDF" },
  { format: "html", label: "Download Offline Backup" },
  { format: "csv", label: "Download Session CSV" },
];

export function SessionBackup({
  eventId, leagueName, seasonName, date, sessionNumber, note,
  currentRound = 1, completed = false, hasSavedRound = false, loadingRound = false, roster = [], courtOrder = [],
}: Props) {
  const [rounds, setRounds] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [courtCountInput, setCourtCountInput] = useState<string>();
  const printableCourtCount = Math.floor(courtOrder.length / 4);
  const courtCount = Number(courtCountInput ?? printableCourtCount);
  const hasValidCourtCount = Number.isSafeInteger(courtCount) && courtCount >= 1 && courtCount <= 100;
  const plannedRounds = rounds ?? Math.max(6, currentRound);

  async function printCourtScoreSheets() {
    setBusy(true);
    setError("");
    try {
      const savedRound = eventId && hasSavedRound ? await getEventRound(eventId, currentRound) : null;
      const courts = savedRound?.courts.map(({ courtNumber }) => courtNumber)
        ?? Array.from({ length: courtCount }, (_, index) => index + 1);
      const [{ buildCourtScoreSheets }, logo] = await Promise.all([
        import("@/lib/data/court-score-sheet-pdf"),
        fetch("/pbk-logo.png"),
      ]);
      if (!logo.ok) throw new Error("Unable to load the Pickleball Kingdom logo. Try again.");
      const bytes = await buildCourtScoreSheets({
        leagueName, seasonName, sessionNumber, date, round: currentRound, courts,
      }, await logo.arrayBuffer());
      const filename = [leagueName, seasonName, `Session-${sessionNumber}`, date, `Round-${currentRound}`,
        "Court-Score-Sheets"].join("-").replace(/[^a-zA-Z0-9_-]+/g, "-");
      downloadReportFile(new Blob([bytes], { type: "application/pdf" }), `${filename}.pdf`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to prepare court score sheets.");
    } finally {
      setBusy(false);
    }
  }

  async function exportBackup(format: Format) {
    setBusy(true);
    setError("");
    let popup: Window | undefined;
    try {
      if (format === "print") popup = openReportWindow();
      const response = await fetch("/api/session-backup", {
        method: "POST",
        body: JSON.stringify({ eventId, playerIds: roster.map(({ id }) => id) }),
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });
      const data = await response.json() as {
        snapshot: SessionSnapshot | null;
        clubRatings: Record<string, number>;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Unable to load the session backup.");

      const backupRoster = new Map(roster.map((player) => [player.id, player]));
      for (const player of data.snapshot?.roster ?? []) {
        const local = backupRoster.get(player.id);
        backupRoster.set(player.id, { ...player, dupr: local?.dupr ?? player.dupr });
      }
      const initialCourts = Array.from({ length: Math.floor(courtOrder.length / 4) }, (_, index) => ({
        court: index + 1,
        players: courtOrder.slice(index * 4, index * 4 + 4).map(({ name }) => name),
      }));
      const snapshot = data.snapshot ?? {
        event: { id: "", seasonId: "", eventDate: date, name: leagueName, leagueName, seasonName, sessionNumber,
          status: "setup", note, currentRound, roundCount: 0, playerCount: backupRoster.size, prizeCents: null },
        standings: [],
        rounds: [],
        roster: [],
      };
      const report = sessionReport({
        ...snapshot,
        event: { ...snapshot.event, playerCount: snapshot.rounds.length ? snapshot.event.playerCount : backupRoster.size },
      }, {
        roster: [...backupRoster.values()], clubRatings: data.clubRatings, initialCourts, plannedRounds,
      });
      if (format === "print" && popup) printReport(popup, report);
      if (format !== "print") await downloadReport(report, format);
    } catch (failure) {
      popup?.close();
      setError(failure instanceof Error ? failure.message : "Unable to prepare the session backup.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="my-6 rounded-xl border border-pbk-line p-4">
      <h2 className="text-xl font-bold">Session Backup</h2>
      {!completed && (
        <label className="my-3 flex items-center gap-3 text-sm text-zinc-300">
          Planned rounds for score sheets
          <input type="number" min={currentRound} max={Math.max(30, currentRound)} value={plannedRounds}
            onChange={(input) => setRounds(input.currentTarget.valueAsNumber || null)}
            className="w-20 rounded-lg border border-zinc-600 bg-pbk-panel p-2 text-white" />
        </label>
      )}
      {error && <p role="alert" className="my-2 text-sm text-red-300">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {options.map(({ format, label }) => (
          <button key={format} type="button" disabled={busy || !date || (!completed &&
            (plannedRounds < currentRound || plannedRounds > Math.max(30, currentRound) || !Number.isInteger(plannedRounds)))}
            onClick={() => void exportBackup(format)}
            className="rounded-xl bg-zinc-800 px-4 py-3 font-bold text-white disabled:opacity-50">
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 border-t border-zinc-700 pt-4">
        <div className="flex flex-wrap items-end gap-3">
          {!hasSavedRound && !loadingRound && (
            <label className="flex flex-col gap-1 text-sm text-zinc-300">
              Courts to print
              <input type="number" min={1} max={100}
                value={courtCountInput ?? (printableCourtCount || "")}
                onChange={(event) => setCourtCountInput(event.currentTarget.value)}
                className="w-24 rounded-lg border border-zinc-600 bg-zinc-900 p-2 text-white" />
            </label>
          )}
          <button type="button" disabled={busy || loadingRound || !date || (!hasSavedRound && !hasValidCourtCount)}
            onClick={() => void printCourtScoreSheets()}
            className="rounded-xl bg-pbk-gold px-4 py-3 font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:opacity-50">
            Print Court Score Sheets
          </button>
        </div>
        <p className="mt-2 text-sm text-zinc-300">Downloads two court sheets per US Letter page for {date}, Round {currentRound}.</p>
      </div>
    </section>
  );
}
