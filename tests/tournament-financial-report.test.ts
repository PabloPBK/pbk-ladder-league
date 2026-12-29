import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { blankFinancialReport, calculateFinancialReport, centsFromInput, parseFinancialReport } from "../lib/data/tournament-financial-report";
import { buildTournamentFinancialPdf } from "../lib/server/tournament-financial-pdf";
import { writeFile } from "node:fs/promises";

function winterWinnerland() {
  const report = blankFinancialReport();
  report.name = "Winter Winnerland by ZZ2";
  report.eventDate = "2026-12-18";
  report.status = "final";
  report.counts = { registered: 215, entered: 199, withdrawn: 15, waitlisted: 1, goal: 600 };
  Object.assign(report.money, {
    stripePayments: 2039609, stripeRefunds: 118214, merchantFees: 68375, manualDiscount: 160653, otherDiscount: 25000,
    owedToPlayers: 290964, owedToTournament: 18936, setupFee: 2500, serviceFee: 261585, textFee: 6965,
  });
  report.expenses = [
    { label: "Medals", amount: 230752, owedToZZ2: 0 },
    { label: "Banners & stickers (2 years)", amount: 0, owedToZZ2: 0 },
    { label: "Food & snacks", amount: 32373, owedToZZ2: 0 },
    { label: "Referees (Matt Arnold & Christine Calawa)", amount: 86000, owedToZZ2: 0 },
  ];
  return report;
}

test("Winter Winnerland reconciles to the approved report without double deductions", () => {
  const t = calculateFinancialReport(parseFinancialReport(winterWinnerland()));
  assert.equal(t.netCollections, 1853020);
  assert.equal(t.platform, 271050);
  assert.equal(t.expectedIncome, 1581970);
  assert.equal(t.perPlayerFee, 215000);
  assert.equal(t.directExpenses, 564125);
  assert.equal(t.totalExpenses, 835175);
  assert.equal(t.netBeforeLiabilities, 1017845);
  assert.equal(t.finalIncome, 726881);
  assert.equal(t.discounts, 185653);
  assert.equal(t.netPerPlayer, 9312);
  assert.equal(t.remainingToGoal, 401);
});

test("receivables, discounts, reimbursements and fee payment status do not change profit", () => {
  const r = winterWinnerland();
  const expected = calculateFinancialReport(r).finalIncome;
  r.money.owedToTournament += 50000;
  r.money.manualDiscount += 20000;
  r.money.platformPaid = 100000;
  r.money.perPlayerPaid = 100000;
  r.expenses[0].owedToZZ2 = 40000;
  const t = calculateFinancialReport(parseFinancialReport(r));
  assert.equal(t.finalIncome, expected);
  assert.equal(t.platformBalance, 171050);
  assert.equal(t.owedToZZ2, 157500);
});

test("manual collections, reversals and fees are calculated and zero denominators are safe", () => {
  const r = blankFinancialReport();
  r.money.manualPayments = 10000;
  r.money.manualRefunds = 500;
  r.money.manualReversals = 1000;
  r.money.manualFees = 100;
  assert.equal(calculateFinancialReport(r).netCollections, 8400);
  assert.equal(calculateFinancialReport(r).participation, null);
  assert.equal(calculateFinancialReport(r).expectedPerPlayer, null);
});

test("validate malformed values and overpayments", () => {
  assert.equal(centsFromInput("72.10"), 7210);
  assert.equal(centsFromInput(".25"), 25);
  assert.ok(Number.isNaN(centsFromInput("1.999")));
  assert.ok(Number.isNaN(centsFromInput("-50")));
  const r = winterWinnerland();
  assert.throws(() => parseFinancialReport({ ...r, eventDate: "2026-02-30" }));
  assert.throws(() => parseFinancialReport({ ...r, counts: { ...r.counts, entered: 216 } }));
  assert.throws(() => parseFinancialReport({ ...r, money: { ...r.money, platformPaid: 300000 } }));
  assert.throws(() => parseFinancialReport({ ...r, money: { ...r.money, perPlayerPaid: 215001 } }));
  assert.throws(() => parseFinancialReport({ ...r, expenses: [{ label: "Test", amount: 1000, owedToZZ2: 1001 }] }));
  assert.throws(() => parseFinancialReport({ ...r, facility: "unrecognized" }));
});

test("generates readable multi-page PDF, including draft and long expense descriptions", async () => {
  const r = parseFinancialReport(winterWinnerland());
  const bytes = await buildTournamentFinancialPdf(r);
  const pdf = await PDFDocument.load(bytes);
  assert.ok(pdf.getPageCount() >= 2 && pdf.getPageCount() <= 4);
  if (process.env.TEST_TOURNAMENT_PDF) await writeFile(process.env.TEST_TOURNAMENT_PDF, new Uint8Array(bytes));
  r.status = "draft";
  r.name = "Tournament with a very long name to ensure proper layout and line wrapping for a report";
  r.expenses = Array.from({ length: 30 }, (_, i) => ({ label: "Long expense description for a referee, equipment purchase, or tournament activity " + i, amount: 5000, owedToZZ2: 2500 }));
  r.notes = "Notes for the tournament. ".repeat(45);
  const longer = await PDFDocument.load(await buildTournamentFinancialPdf(parseFinancialReport(r)));
  assert.ok(longer.getPageCount() > pdf.getPageCount());
});
