import type { HistoryEventDetail } from "./history";

export type BackupPlayer = {
  id: string;
  name: string;
  checkedIn: boolean;
  dupr: number | null;
  duprId: string | null;
};

export type SessionSnapshot = HistoryEventDetail & { roster: BackupPlayer[] };
type RoundAssignment = { court: number; players: string[] };
type Cell = string | number | null;
type Section = { title: string; headers?: string[]; columnWidths?: number[]; rows?: Cell[][]; notes?: string[]; worksheet?: boolean };

export const standingsHeaders = ["Rank", "Player", "GP", "Wins", "Losses", "PF", "PA", "+/−"];
const courtHeaders = ["Court", "Team 1", "Score", "Team 2", "Score", "Players awaiting pairing"];

export function sessionReport(
  { event, standings, rounds }: HistoryEventDetail,
  backup?: { roster: BackupPlayer[]; clubRatings: Record<string, number>; initialCourts: RoundAssignment[]; plannedRounds: number },
) {
  const complete = event.status === "complete";
  const title = backup ? "Session Backup" : "Session Results";
  const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  const filename = [event.leagueName, event.seasonName, `Session-${event.sessionNumber}`, event.eventDate,
    `Round-${event.currentRound}`, title].join("-").normalize("NFKD").replace(/[^a-zA-Z0-9_-]+/g, "-");
  const metadata: Cell[][] = [
    ["League", event.leagueName], ["Season", event.seasonName], ["Session", event.sessionNumber],
    ["Date", event.eventDate], ["Status", complete ? "Complete" : rounds.length ? "In progress" : "Before play"],
    ["Players", event.playerCount], [complete ? "Total rounds" : "Rounds recorded", event.roundCount],
    ["Prize money", event.prizeCents === null ? "Unspecified" : currency.format(event.prizeCents / 100)],
  ];
  if (backup) metadata.push(["Snapshot generated", new Date().toISOString()]);
  if (event.note && backup) metadata.push(["Session notes", event.note]);
  const sections: Section[] = [{ title: "Session details", headers: ["Field", "Value"], rows: metadata }];

  if (backup) {
    sections.push({
      title: "Registered roster",
      headers: ["Player", "Checked in", "DUPR rating", "DUPR ID", "Club rating"],
      rows: backup.roster.map((player) => [
        player.name, player.checkedIn ? "Yes" : "No", player.dupr, player.duprId, backup.clubRatings[player.id] ?? null,
      ]),
    });
  }

  if (rounds.length || complete) sections.push({
    title: complete ? "Final standings" : "Current standings",
    headers: standingsHeaders,
    rows: standings.map((row) => [row.rank, row.name, row.gamesPlayed, row.wins, row.losses,
      row.pointsFor, row.pointsAgainst, row.pointDifferential]),
  });

  for (const round of rounds) {
    sections.push({
      title: `Round ${round.roundNumber} · ${round.status === "complete" ? "Complete" : "In progress"}`,
      headers: courtHeaders,
      rows: round.courts.map((court) => [court.courtNumber, court.team1.map(({ name }) => name).join(" / "),
        court.team1Score, court.team2.map(({ name }) => name).join(" / "), court.team2Score,
        court.unpaired?.map(({ name }) => name).join(" / ") ?? ""]),
      notes: round.byes.map((bye) => `Bye · ${bye.name}${bye.awardedWin ? " (win awarded)" : ""}`),
    });
  }

  if (backup && !complete) {
    if (!rounds.length && backup.initialCourts.length) sections.push({
      title: "Round 1 court preview",
      headers: ["Court", "Players in check-in order"],
      rows: backup.initialCourts.map(({ court, players }) => [court, players.join(" / ")]),
      notes: ["Confirm teams at each court and record the pairings on the score sheet."],
    });
    sections.push({
      title: "Manual ladder movement",
      notes: [
        "Record each court’s teams and scores before moving anyone. If the current round is already assigned, use those teams.",
        "Both winners move up one court toward Court 1. Both losers move down one court. Court 1 winners and bottom-court losers stay. On a single court, everyone stays.",
        "Assign partners at each new court after movement and record them before play. Record any byes separately.",
        "Use one line per player on the standings worksheet. Tally games, wins, losses, points for and against, and point differential. Rank by wins, then point differential, then points for.",
      ],
    });
    const courtCount = Math.max(1, backup.initialCourts.length, ...rounds.map(({ courts }) => courts.length),
      Math.ceil(backup.roster.length / 4));
    const lastRound = rounds.at(-1);
    const firstSheet = lastRound?.status === "complete" ? lastRound.roundNumber + 1 : lastRound?.roundNumber ?? 1;
    for (let round = firstSheet; round <= backup.plannedRounds; round++) {
      const recorded = lastRound?.roundNumber === round ? lastRound.courts : [];
      sections.push({
        title: `Round ${round} score sheet`,
        headers: ["Court", "Team 1 players", "Score", "Team 2 players", "Score"],
        rows: Array.from({ length: courtCount }, (_, index) => {
          const court = recorded[index];
          return [court?.courtNumber ?? index + 1, court?.team1.map(({ name }) => name).join(" / ") ?? "",
            court?.team1Score ?? null, court?.team2.map(({ name }) => name).join(" / ") ?? "", court?.team2Score ?? null];
        }),
        notes: ["Byes / notes __________________________________________________________________"],
        worksheet: true,
      });
    }
    sections.push({
      title: "Standings worksheet", headers: standingsHeaders,
      rows: (backup.roster.length ? backup.roster : Array.from({ length: courtCount * 4 }, () => ({ name: "" })))
        .map(({ name }) => [null, name, null, null, null, null, null, null]),
      worksheet: true,
    });
  }

  return { title, filename, sections };
}

export type SessionReport = ReturnType<typeof sessionReport>;

const escapedCharacters: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
function escapeHtml(value: Cell) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => escapedCharacters[character]);
}

export function reportHtml(report: SessionReport) {
  const { title, filename, sections } = report;
  const content = sections.map(({ title, notes, headers, rows, worksheet }) => {
    const table = headers && rows
      ? `<table><thead><tr>${headers.map((value) => `<th scope="col">${escapeHtml(value)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
      : "";
    return `<section${worksheet ? ' class="worksheet"' : ""}><h2>${escapeHtml(title)}</h2>${table}
      ${(notes ?? []).map((note) => `<p>${escapeHtml(note)}</p>`).join("")}</section>`;
  }).join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(filename)}</title>
    <style>
      @page { size: letter portrait; margin: 0.5in; }
      :root { color-scheme: light; }
      body { color: #000; background: #fff; font: 11pt Arial, sans-serif; }
      h1 { font-size: 19pt; } h2 { font-size: 13pt; break-after: avoid; page-break-after: avoid; }
      table { width: 100%; border-collapse: collapse; margin: 0 0 12pt; font-size: 10pt; }
      th, td { padding: 4pt; border: 0.6pt solid #666; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      p { white-space: pre-wrap; }
      .worksheet td { height: 20pt; }
      @media screen { body { max-width: 850px; margin: 24px auto; padding: 0 16px; } }
      @media print { .worksheet { break-before: page; } }
    </style></head><body><h1>${escapeHtml(title)}</h1>${content}</body></html>`;
}

export function reportCsv(report: SessionReport) {
  const rows = report.sections.flatMap(({ title, headers, rows, notes }) => [
    [title], ...(headers ? [headers] : []), ...rows ?? [], ...(notes ?? []).map((note) => [note]), [],
  ]);
  return rows.map((row) => row.map((value) => {
    let cell = String(value ?? "");
    if (typeof value === "string" && /^(?:\s*[=+@-]|[\t\r\n])/.test(cell)) cell = "'" + cell;
    return '"' + cell.replace(/"/g, '""') + '"';
  }).join(",")).join("\r\n");
}

export function openReportWindow() {
  const popup = window.open("", "_blank");
  if (!popup) throw new Error("Allow pop-ups to print or save the report as a PDF.");
  popup.opener = null;
  popup.document.body.textContent = "Preparing your report…";
  return popup;
}

export function printReport(popup: Window, report: SessionReport) {
  if (popup.closed) return;
  popup.document.open();
  popup.document.write(reportHtml(report));
  popup.document.close();
  popup.requestAnimationFrame(() => {
    popup.focus();
    popup.print();
  });
}

export async function downloadReport(report: SessionReport, format: "html" | "csv" | "pdf") {
  const blob = format === "pdf"
    ? new Blob([await (await import("./session-report-pdf")).buildSessionPdf(report)], { type: "application/pdf" })
    : format === "html"
    ? new Blob([reportHtml(report)], { type: "text/html;charset=utf-8" })
    : new Blob(["\uFEFF", reportCsv(report)], { type: "text/csv;charset=utf-8" });
  downloadReportFile(blob, `${report.filename}.${format}`);
}

export function downloadReportFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
