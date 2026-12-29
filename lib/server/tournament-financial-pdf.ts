import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { calculateFinancialReport, facilityLabels, usd, type FinancialReport } from "@/lib/data/tournament-financial-report";

export async function buildTournamentFinancialPdf(report: FinancialReport): Promise<ArrayBuffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.name + " - Tournament Revenue & Expense Report");
  pdf.setAuthor("Pickleball Kingdom / ZZ2");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const blue = rgb(0.13, 0.31, 0.45), ink = rgb(0.12, 0.17, 0.21);
  const white = rgb(1, 1, 1), pale = rgb(0.93, 0.95, 0.97), muted = rgb(0.33, 0.38, 0.42);
  const width = 516, left = 48;
  const valid = new Set(regular.getCharacterSet());
  const plain = (s: string) => [...s.normalize("NFKC")].map(c => valid.has(c.codePointAt(0)!) ? c : " ").join("").replace(/\s+/g, " ").trim();
  function wrap(s: string, max: number, size: number, font: PDFFont) {
    const lines: string[] = []; let line = "";
    for (const word of plain(s).split(" ")) {
      const next = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= max) { line = next; continue; }
      if (line) lines.push(line);
      line = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(line + char, size) > max) { lines.push(line); line = ""; }
        line += char;
      }
    }
    if (line || !lines.length) lines.push(line);
    return lines;
  }
  let page = pdf.addPage([612, 792]), y = 742;
  const text = (value: string, x: number, pos: number, size: number, font = regular, color = ink) =>
    page.drawText(plain(value), { x, y: pos, size, font, color });
  function header(continuation = false) {
    const title = continuation ? "Tournament Revenue & Expense Report (cont.)" : "Tournament Revenue & Expense Report";
    text(title, left, y, continuation ? 18 : 22, bold, blue); y -= 30;
    for (const line of wrap(report.name, width, 17, bold)) { text(line, left, y, 17, bold, blue); y -= 22; }
    text(`${facilityLabels[report.facility]}  |  ${report.eventDate}  |  ${report.status === "draft" ? "DRAFT" : "FINAL REPORT"}  |  USD`, left, y, 10, regular, muted);
    y -= 22;
  }
  header();
  function newPage() { page = pdf.addPage([612, 792]); y = 744; header(true); }
  function ensure(height: number) { if (y - height < 58) newPage(); }
  function section(title: string) { ensure(60); y -= 5; text(title, left, y, 13, bold, blue); y -= 12; }
  function table(headers: string[], rows: string[][], widths: number[] = [350, 166], total = true) {
    const drawRow = (cells: string[], index: number, isHeader = false) => {
      const emphasis = !isHeader && total && index === rows.length - 1;
      const font = isHeader || emphasis ? bold : regular;
      const cellSize = widths.length > 3 ? 8.3 : 9.5;
      const cellLines = cells.map((cell, i) => wrap(cell, widths[i] - 14, cellSize, font));
      const h = Math.max(21, Math.max(...cellLines.map(lines => lines.length)) * 12 + 9);
      if (!isHeader && y - h < 58) { newPage(); drawRow(headers, -1, true); }
      page.drawRectangle({ x: left, y: y - h, width, height: h, color: isHeader ? blue : emphasis || index % 2 === 0 ? pale : white });
      let x = left;
      cellLines.forEach((lines, i) => {
        for (let k = 0; k < lines.length; k++) {
          const line = lines[k];
          const tx = i > 0 ? x + widths[i] - 7 - font.widthOfTextAtSize(line, cellSize) : x + 7;
          text(line, tx, y - 13 - k * 12, cellSize, font, isHeader ? white : ink);
        }
        x += widths[i];
      });
      y -= h;
    };
    drawRow(headers, -1, true); rows.forEach((row, index) => drawRow(row, index)); y -= 7;
  }
  function note(value: string) {
    for (const line of wrap(value, width, 9, regular)) { ensure(13); text(line, left, y - 2, 9, regular, muted); y -= 12; }
    y -= 5;
  }
  const m = report.money, c = report.counts, t = calculateFinancialReport(report);
  const count = (n: number) => n.toLocaleString("en-US");
  const pct = (n: number | null) => n === null ? "N/A" : n.toFixed(2) + "%";
  const optionalMoney = (n: number | null) => n === null ? "N/A" : usd(n);
  const deduction = (n: number) => n ? "(" + usd(n) + ")" : usd(0);
  section("Executive Summary");
  table(["Metric", "Amount / Value"], [
    ["Total registered", count(c.registered)], ["Entered in events", count(c.entered) + " (" + pct(t.participation) + ")"],
    ["Withdrawn", count(c.withdrawn)], ["Waiting list only", count(c.waitlisted)],
    ["Participation goal / achieved", count(c.goal) + " / " + pct(t.goalAchieved)],
  ], undefined, false);
  section("Revenue & Collections (USD)");
  table(["Source", "Payments", "Refunds", "Reversals", "Fees", "Net collections"], [
    ["Stripe", usd(m.stripePayments), deduction(m.stripeRefunds), deduction(m.stripeReversals), deduction(m.merchantFees), usd(t.stripeNet)],
    ["Manual / other", usd(m.manualPayments), deduction(m.manualRefunds), deduction(m.manualReversals), deduction(m.manualFees), usd(t.manualNet)],
    ["Totals", usd(t.gross), deduction(m.stripeRefunds + m.manualRefunds), deduction(m.stripeReversals + m.manualReversals), deduction(m.merchantFees + m.manualFees), usd(t.netCollections)],
  ], [86, 86, 86, 86, 82, 90]);
  section("Discounts (USD)");
  table(["Category", "Amount"], [
    ["Manual", usd(m.manualDiscount)], ["Member", usd(m.memberDiscount)], ["Senior", usd(m.seniorDiscount)],
    ["Junior", usd(m.juniorDiscount)], ["Collegiate", usd(m.collegiateDiscount)], ["Other", usd(m.otherDiscount)],
    ["Total discounts", usd(t.discounts)],
  ]);
  note("Discounts are reported separately and are not deducted from actual collections again.");
  section("Amounts Owed");
  table(["Category", "Amount"], [["Owed to players", usd(m.owedToPlayers)], ["Owed to tournament", usd(m.owedToTournament)]], undefined, false);
  note("Outstanding player liabilities are deducted in projected final income; receivables are not counted until collected.");
  newPage();
  section("Platform Fees (USD)");
  table(["Line item", "Amount"], [
    ["Setup fee", usd(m.setupFee)], ["PB Brackets service fees", usd(m.serviceFee)], ["Player text messaging fees", usd(m.textFee)],
    ["Total platform fees", usd(t.platform)], ["Already paid", deduction(m.platformPaid)], ["Remaining balance", usd(t.platformBalance)],
  ]);
  section("Expected Income (USD)");
  table(["Line item", "Amount"], [["Net collections", usd(t.netCollections)], ["Total platform fees", deduction(t.platform)], ["Expected income", usd(t.expectedIncome)]]);
  section("Expense & Liability Summary");
  table(["Direct operating expense", "Amount", "Still owed to ZZ2"], [
    [`Per-player fee (${count(c.registered)} x ${usd(m.perPlayerRate)})`, usd(t.perPlayerFee), usd(t.perPlayerFee - m.perPlayerPaid)],
    ...report.expenses.map(expense => [expense.label, usd(expense.amount), usd(expense.owedToZZ2)]),
    ["Total direct operating expenses", usd(t.directExpenses), usd(t.owedToZZ2 - (report.setupOwedToZZ2 ? m.setupFee : 0))],
  ], [290, 110, 116]);
  table(["Total expenses and balances", "Amount"], [
    ["Total operating and platform expenses", usd(t.totalExpenses)],
    ["Total still owed to ZZ2 (included in expenses)", usd(t.owedToZZ2)],
  ]);
  ensure(165);
  section("Final Net Income");
  table(["Line item", "Amount"], [
    ["Expected income", usd(t.expectedIncome)], ["Direct operating expenses", deduction(t.directExpenses)],
    ["Net income before player liabilities", usd(t.netBeforeLiabilities)], ["Outstanding amounts owed to players", deduction(m.owedToPlayers)],
    ["Final projected net income", usd(t.finalIncome)],
  ]);
  section("Key Reporting Metrics");
  table(["Metric", "Value"], [
    ["Net collections per entered player", optionalMoney(t.netPerPlayer)], ["Expected income per entered player", optionalMoney(t.expectedPerPlayer)],
    ["Players remaining to participation goal", t.remainingToGoal === null ? "N/A" : count(t.remainingToGoal)],
    ["Merchant fees as % of gross payments", pct(t.gross ? (m.merchantFees + m.manualFees) / t.gross * 100 : null)],
    ["Refunds as % of gross payments", pct(t.gross ? (m.stripeRefunds + m.manualRefunds) / t.gross * 100 : null)],
    ["Platform fees as % of gross payments", pct(t.gross ? t.platform / t.gross * 100 : null)],
  ], undefined, false);
  section("Reporting Notes");
  note("The platform fee total is deducted once in expected income, regardless of payment status. Amounts owed to ZZ2 are already included in expenses, not additional deductions. Outstanding amounts owed to players must be additional to refunds already processed.");
  if (report.notes) note(report.notes);
  pdf.getPages().forEach((p, i) => {
    p.drawLine({ start: { x: left, y: 40 }, end: { x: 564, y: 40 }, thickness: 0.5, color: blue });
    p.drawText("Tournament financial reporting  |  " + (report.status === "draft" ? "Draft" : "Final"), { x: left, y: 25, size: 8, color: muted, font: regular });
    p.drawText(String(i + 1) + " / " + String(pdf.getPageCount()), { x: 535, y: 25, size: 8, color: muted, font: regular });
  });
  return Uint8Array.from(await pdf.save()).buffer;
}
