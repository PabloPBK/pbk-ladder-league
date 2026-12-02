import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { noShowMoney, noShowReportDateBasis, noShowReportTotals, type NoShowReportEvent, type NoShowReportRange } from "../data/open-play-no-show-billing";

const navy = rgb(0.06, 0.10, 0.18);
const muted = rgb(0.29, 0.35, 0.44);
const pale = rgb(0.94, 0.96, 0.99);
const rule = rgb(0.82, 0.86, 0.92);
const white = rgb(1, 1, 1);
const gold = rgb(0.98, 0.87, 0.10);
const pageWidth = 612;
const pageHeight = 792;
const margin = 42;
const width = pageWidth - margin * 2;

const calendarDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const clockTime = new Intl.DateTimeFormat("en-US", { timeStyle: "short", timeZone: "UTC" });
const recordedAt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", month: "short", day: "numeric", year: "numeric",
  hour: "numeric", minute: "2-digit", timeZoneName: "short",
});

function displayDate(date: string) {
  return calendarDate.format(new Date(`${date}T00:00:00Z`));
}

export async function buildNoShowReportPdf(range: NoShowReportRange, events: NoShowReportEvent[]): Promise<ArrayBuffer> {
  const document = await PDFDocument.create();
  document.setTitle("Open-play no-show report");
  document.setAuthor("Pickleball Kingdom Northwest");
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const totals = noShowReportTotals(events);
  const dates = range.start === range.end ? displayDate(range.start)
    : `${displayDate(range.start)} – ${displayDate(range.end)}`;
  let page = document.addPage([pageWidth, pageHeight]);
  let y = 0;

  function safe(value: string) {
    return [...value.normalize("NFKC")].map((character) => supported.has(character.codePointAt(0)!) ? character : "?").join("");
  }

  function draw(value: string, x: number, baseline: number, size = 10, color = navy, font = regular) {
    page.drawText(safe(value), { x, y: baseline, size, color, font });
  }

  function header() {
    page.drawRectangle({ x: 0, y: 677, width: pageWidth, height: 115, color: navy });
    page.drawRectangle({ x: margin, y: 750, width: 22, height: 3, color: gold });
    draw("PICKLEBALL KINGDOM LYNNWOOD", margin + 30, 747, 10, white, bold);
    draw("Open-play no-show report", margin, 710, 25, white, bold);
    draw(`${dates}   |   ${noShowReportDateBasis(range)} (Pacific time)`, margin, 690, 10, white);
    y = 651;
  }

  function ensureSpace(height: number) {
    if (y - height >= 52) return;
    page = document.addPage([pageWidth, pageHeight]);
    header();
  }

  function wrap(value: string, size: number, font: PDFFont) {
    const lines: string[] = [];
    const fits = (text: string) => font.widthOfTextAtSize(text, size) <= width;
    for (const paragraph of value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").split("\n")) {
      let line = "";
      for (const word of safe(paragraph.trim()).split(/\s+/)) {
        if (!word) continue;
        const combined = line ? `${line} ${word}` : word;
        if (fits(combined)) {
          line = combined;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const character of word) {
          if (line && !fits(line + character)) {
            lines.push(line);
            line = "";
          }
          line += character;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  function paragraph(value: string, size = 10, color = navy, font = regular) {
    const lineHeight = size + 4;
    for (const line of wrap(value, size, font)) {
      ensureSpace(lineHeight);
      if (line) draw(line, margin, y, size, color, font);
      y -= lineHeight;
    }
  }

  header();
  const metrics = [
    { label: "Recorded charges", amount: totals.chargeCents },
    { label: "Refunds", amount: totals.refundCents },
    { label: "Net after refunds", amount: totals.netCents },
  ];
  const metricWidth = (width - 24) / 3;
  for (const [index, metric] of metrics.entries()) {
    const x = margin + index * (metricWidth + 12);
    page.drawRectangle({ x, y: 588, width: metricWidth, height: 67, color: pale, borderColor: rule, borderWidth: 0.7 });
    draw(metric.label, x + 13, 632, 11, muted, bold);
    draw(noShowMoney(metric.amount), x + 13, 602, 20, navy, bold);
  }
  y = 567;
  const counts = ([
    [totals.charges, "charge"], [totals.refunds, "refund"], [totals.exceptions, "exception"],
  ] as const).map(([count, noun]) => `${count} ${noun}${count === 1 ? "" : "s"}`);
  paragraph(counts.join("  ·  "), 11, navy, bold);
  if (totals.unknownCharges) {
    const count = totals.unknownCharges;
    paragraph(`${count} ${count === 1 ? "charge has" : "charges have"} no recorded amount. The totals exclude those amounts.`, 10, muted);
  }
  y -= 12;

  if (!events.length) paragraph("No charges, refunds, or exceptions match these dates.", 11, muted);
  for (const [kind, title] of [
    ["Exception", "Exceptions"], ["Charge", "Charges"], ["Refund", "Refunds"],
  ] as const) {
    const entries = events.filter(({ event }) => event === kind);
    if (!entries.length) continue;
    ensureSpace(105);
    paragraph(title, 15, navy, bold);
    y -= 7;

    for (const entry of entries) {
      ensureSpace(75);
      const amount = entry.event === "Exception" ? "No charge"
        : entry.amount_cents === null ? "Amount unrecorded" : noShowMoney(entry.amount_cents);
      paragraph(`${entry.player_name}  ·  ${amount}`, 12, navy, bold);
      const playedOn = displayDate(entry.session_date);
      paragraph(entry.session_time
        ? `Open play: ${entry.session_name}  ·  ${playedOn}, ${clockTime.format(new Date(`2000-01-01T${entry.session_time}Z`))}`
        : `Open-play date: ${playedOn}`, 10, muted);
      paragraph(`Recorded by ${entry.staff_name}  ·  ${recordedAt.format(new Date(entry.recorded_at))}`, 10, muted);
      if (entry.reason) paragraph(`Reason: ${entry.reason}`);
      if (entry.notes) paragraph(`Notes: ${entry.notes}`);
      page.drawRectangle({ x: margin, y: y - 3, width, height: 0.7, color: rule });
      y -= 16;
    }
    y -= 8;
  }

  for (const [index, sheet] of document.getPages().entries()) {
    sheet.drawText(`Pickleball Kingdom Northwest   /   Staff report`, { x: margin, y: 29, size: 9, color: muted, font: regular });
    const counter = `Page ${index + 1} of ${document.getPageCount()}`;
    sheet.drawText(counter, { x: pageWidth - margin - regular.widthOfTextAtSize(counter, 9), y: 29, size: 9, color: muted, font: regular });
  }
  return new Uint8Array(await document.save()).buffer;
}
