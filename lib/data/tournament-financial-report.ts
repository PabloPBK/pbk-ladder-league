export const countFields = [
  ["registered", "Total registered"], ["entered", "Entered in events"],
  ["withdrawn", "Withdrawn"], ["waitlisted", "Waiting list only"], ["goal", "Participation goal"],
] as const;

export const moneySections = [
  { title: "Revenue & collections", fields: [
    ["stripePayments", "Stripe payments"], ["manualPayments", "Manual / other payments"],
    ["stripeRefunds", "Stripe refunds"], ["manualRefunds", "Manual / other refunds"],
    ["stripeReversals", "Stripe reversals"], ["manualReversals", "Manual / other reversals"],
    ["merchantFees", "Stripe / merchant fees"], ["manualFees", "Other collection fees"],
  ] },
  { title: "Discounts", fields: [
    ["manualDiscount", "Manual discounts"], ["memberDiscount", "Member discounts"],
    ["seniorDiscount", "Senior discounts"], ["juniorDiscount", "Junior discounts"],
    ["collegiateDiscount", "Collegiate discounts"], ["otherDiscount", "Other discounts"],
  ] },
  { title: "Amounts owed", fields: [
    ["owedToPlayers", "Still owed to players"], ["owedToTournament", "Still owed to tournament"],
  ] },
  { title: "Platform fees", fields: [
    ["setupFee", "Setup fee"], ["serviceFee", "PB Brackets service fees"],
    ["textFee", "Player text messaging fees"], ["platformPaid", "Platform fees already paid"],
  ] },
  { title: "Per-player fee", fields: [
    ["perPlayerRate", "Fee per registered player"], ["perPlayerPaid", "Per-player fees already paid to ZZ2"],
  ] },
] as const;

export type CountKey = typeof countFields[number][0];
export type MoneyKey = typeof moneySections[number]["fields"][number][0];
export const moneyFields = moneySections.flatMap<readonly [MoneyKey, string]>(section => section.fields);
export type FinancialFacility = "lynnwood" | "poulsbo" | "other";
export const facilityLabels: Record<FinancialFacility, string> = { lynnwood: "Lynnwood", poulsbo: "Poulsbo", other: "Other" };
export type Expense = { label: string; amount: number; owedToZZ2: number };
export type FinancialReport = {
  name: string; facility: FinancialFacility; eventDate: string; status: "draft" | "final";
  counts: Record<CountKey, number>; money: Record<MoneyKey, number>;
  setupOwedToZZ2: boolean; expenses: Expense[]; notes: string;
};
export type SavedFinancialReport = { id: string; revision: string; updated_at: string; report: FinancialReport };
export const defaultExpenses = ["Medals", "Banners & stickers", "Food & snacks", "Referees"];
export const maxMoney = 999999999;
export const maxCount = 100000;
export const maxExpenses = 30;

export function blankFinancialReport(facility: FinancialFacility = "lynnwood"): FinancialReport {
  return {
    name: "", facility, eventDate: "", status: "draft",
    counts: Object.fromEntries(countFields.map(([key]) => [key, 0])) as FinancialReport["counts"],
    money: Object.fromEntries(moneyFields.map(([key]) => [key, key === "perPlayerRate" ? 1000 : 0])) as FinancialReport["money"],
    setupOwedToZZ2: true,
    expenses: defaultExpenses.map(label => ({ label, amount: 0, owedToZZ2: 0 })), notes: "",
  };
}

export function centsFromInput(value: string): number {
  const normalized = value.trim();
  if (normalized === "") return 0;
  if (!/^\d{0,7}(?:\.\d{0,2})?$/.test(normalized) || normalized === ".") return NaN;
  const [dollars, cents = ""] = normalized.split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}
export function moneyInput(cents: number) { return cents === 0 ? "" : (cents / 100).toFixed(2); }
export function usd(cents: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100); }

export function calculateFinancialReport(report: FinancialReport) {
  const m = report.money;
  const c = report.counts;
  const stripeNet = m.stripePayments - m.stripeRefunds - m.stripeReversals - m.merchantFees;
  const manualNet = m.manualPayments - m.manualRefunds - m.manualReversals - m.manualFees;
  const gross = m.stripePayments + m.manualPayments;
  const netCollections = stripeNet + manualNet;
  const discounts = m.manualDiscount + m.memberDiscount + m.seniorDiscount + m.juniorDiscount + m.collegiateDiscount + m.otherDiscount;
  const platform = m.setupFee + m.serviceFee + m.textFee;
  const platformBalance = platform - m.platformPaid;
  const perPlayerFee = c.registered * m.perPlayerRate;
  const directExpenses = report.expenses.reduce((sum, expense) => sum + expense.amount, perPlayerFee);
  const totalExpenses = directExpenses + platform;
  const expectedIncome = netCollections - platform;
  const netBeforeLiabilities = expectedIncome - directExpenses;
  const finalIncome = netBeforeLiabilities - m.owedToPlayers;
  // These are outstanding amounts already included in expenses, never extra deductions.
  const owedToZZ2 = perPlayerFee - m.perPlayerPaid + (report.setupOwedToZZ2 ? m.setupFee : 0) +
    report.expenses.reduce((sum, expense) => sum + expense.owedToZZ2, 0);
  return {
    stripeNet, manualNet, gross, discounts, netCollections, platform, platformBalance, expectedIncome,
    perPlayerFee, directExpenses, totalExpenses, netBeforeLiabilities, finalIncome, owedToZZ2,
    participation: c.registered ? c.entered / c.registered * 100 : null,
    goalAchieved: c.goal ? c.entered / c.goal * 100 : null,
    remainingToGoal: c.goal ? Math.max(0, c.goal - c.entered) : null,
    netPerPlayer: c.entered ? Math.round(netCollections / c.entered) : null,
    expectedPerPlayer: c.entered ? Math.round(expectedIncome / c.entered) : null,
  };
}

export function parseFinancialReport(value: unknown): FinancialReport {
  if (!value || typeof value !== "object") throw new Error("Enter the tournament report.");
  const candidate = value as Partial<FinancialReport>;
  if (typeof candidate.name !== "string" || !candidate.name.trim() || candidate.name.trim().length > 120) throw new Error("Enter a tournament name (up to 120 characters).");
  if (candidate.facility !== "lynnwood" && candidate.facility !== "poulsbo" && candidate.facility !== "other") throw new Error("Choose a facility.");
  if (typeof candidate.eventDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(candidate.eventDate) ||
      !Number.isFinite(Date.parse(candidate.eventDate)) || new Date(candidate.eventDate).toISOString().slice(0, 10) !== candidate.eventDate) throw new Error("Enter a valid tournament date.");
  if (candidate.status !== "draft" && candidate.status !== "final") throw new Error("Invalid report status.");
  if (!candidate.counts || !candidate.money) throw new Error("Enter the report amounts.");
  function integer(value: unknown, max: number, label: string): number {
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) throw new Error(`Enter a valid nonnegative amount for ${label}.`);
    return value;
  }
  const counts = Object.fromEntries(countFields.map(([key, label]) => [key, integer(candidate.counts![key], maxCount, label)])) as FinancialReport["counts"];
  if (counts.entered + counts.withdrawn + counts.waitlisted > counts.registered) throw new Error("Entered, withdrawn and waitlisted players cannot exceed total registrations.");
  const money = Object.fromEntries(moneyFields.map(([key, label]) => [key, integer(candidate.money![key], maxMoney, label)])) as FinancialReport["money"];
  if (!Array.isArray(candidate.expenses) || candidate.expenses.length > maxExpenses) throw new Error("Enter no more than 30 operating expense lines.");
  const expenses = candidate.expenses.map((item, i) => {
    if (!item || typeof item.label !== "string" || !item.label.trim() || item.label.trim().length > 100) throw new Error(`Enter a description for expense ${i + 1}.`);
    const label = item.label.trim();
    const amount = integer(item.amount, maxMoney, label);
    const owedToZZ2 = integer(item.owedToZZ2, maxMoney, `${label}: owed to ZZ2`);
    if (owedToZZ2 > amount) throw new Error(`Amount owed to ZZ2 cannot exceed the ${label} expense.`);
    return { label, amount, owedToZZ2 };
  });
  if (typeof candidate.notes !== "string" || candidate.notes.length > 1500 || typeof candidate.setupOwedToZZ2 !== "boolean") throw new Error("Enter valid reporting notes and setup fee status.");
  const report: FinancialReport = { name: candidate.name.trim(), facility: candidate.facility, eventDate: candidate.eventDate, status: candidate.status, counts, money, expenses, setupOwedToZZ2: candidate.setupOwedToZZ2, notes: candidate.notes.trim() };
  const totals = calculateFinancialReport(report);
  if (totals.platformBalance < 0) throw new Error("Platform fees already paid cannot exceed total platform fees.");
  if (money.perPlayerPaid > totals.perPlayerFee) throw new Error("Per-player fees paid cannot exceed the calculated per-player fee.");
  if (report.setupOwedToZZ2 && money.platformPaid > totals.platform - money.setupFee) throw new Error("Platform payments conflict with the unpaid setup fee. Uncheck the setup fee balance if it has been paid.");
  return report;
}
