import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { paidEntryMix, reportableRevenueSessions, revenueForReport, type SeasonRevenueSession, type summarizeSeasonRevenue } from "@/lib/data/league-session-revenue";
import { formatPrizeMoney } from "@/zz2-site/lib/league-contract";

export async function buildSeasonRevenuePdf(
  league: string,
  season: string,
  totals: ReturnType<typeof summarizeSeasonRevenue>,
  sessions: SeasonRevenueSession[] = [],
  results?: { complete: boolean; leader?: { name: string; wins: number; losses: number } },
): Promise<ArrayBuffer> {
  const document = await PDFDocument.create();
  document.setTitle(`${season} Revenue Report`);
  document.setAuthor("Pickleball Kingdom");

  let page = document.addPage([612, 792]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const dark = rgb(0.07, 0.15, 0.12);
  const muted = rgb(0.29, 0.34, 0.31);
  const white = rgb(1, 1, 1);
  const rule = rgb(0.85, 0.88, 0.85);
  const green = rgb(0.11, 0.36, 0.25);
  const gold = rgb(0.96, 0.77, 0.20);
  const mix = paidEntryMix(totals.members, totals.nonmembers);
  const count = new Intl.NumberFormat("en-US");

  const text = (value: string, x: number, y: number, size = 11, color = dark, font = regular) =>
    page.drawText(value, { x, y, size, color, font });
  const box = (x: number, y: number, width: number, height: number, color: ReturnType<typeof rgb>) =>
    page.drawRectangle({ x, y, width, height, color });
  const divider = (y: number) => box(46, y, 520, 1, rule);

  const safeCharacters = new Set(regular.getCharacterSet());
  function fittedText(value: string, maxWidth: number, size: number, font = regular) {
    let valueToDraw = [...value.normalize("NFKC")]
      .map((character) => safeCharacters.has(character.codePointAt(0) ?? 0) ? character : " ")
      .join("").replace(/\s+/g, " ").trim();
    if (font.widthOfTextAtSize(valueToDraw, size) <= maxWidth) return valueToDraw;
    while (font.widthOfTextAtSize(valueToDraw + "...", size) > maxWidth) valueToDraw = valueToDraw.slice(0, -1);
    return valueToDraw + "...";
  }

  const subtitle = fittedText([league.trim(), season].filter(Boolean).join("  /  "), 520, 13);

  function amountRow(label: string, cents: number, y: number, left: number, right: number) {
    text(label, left, y, 10, muted);
    const amount = formatPrizeMoney(cents);
    text(amount, right - bold.widthOfTextAtSize(amount, 11), y, 11, dark, bold);
  }

  box(0, 637, 612, 155, dark);
  box(46, 745, 28, 3, gold);
  text("PICKLEBALL KINGDOM", 82, 741, 10, white, bold);
  text("Season Revenue Report", 46, 688, 32, white, bold);
  text(subtitle, 47, 662, 13, white);

  box(46, 543, 250, 68, rgb(0.94, 0.96, 0.94));
  box(310, 543, 256, 68, rgb(0.99, 0.96, 0.85));
  text("Gross revenue", 60, 588, 11, dark, bold);
  text(formatPrizeMoney(totals.gross), 60, 558, 24, dark, bold);
  text("Season prize set aside", 324, 588, 11, dark, bold);
  text(formatPrizeMoney(totals.seasonContribution), 324, 558, 24, dark, bold);

  text("Recorded entries by membership", 46, 512, 16, dark, bold);
  text(`${count.format(totals.players)} paid entries across saved session reports`, 46, 491, 10, muted);
  box(46, 462, 520, 12, mix ? gold : rule);
  if (mix && totals.members > 0) box(46, 462, 520 * totals.members / totals.players, 12, green);
  const memberLabel = mix ? `${mix.members.toFixed(1)}% members` : "Members";
  const nonmemberLabel = mix ? `${mix.nonmembers.toFixed(1)}% non-members` : "Non-members";
  text(`${memberLabel}  /  ${count.format(totals.members)} entries`, 46, 439, 11, green, bold);
  text(`${nonmemberLabel}  /  ${count.format(totals.nonmembers)} entries`, 310, 439, 11, dark, bold);
  text(`${count.format(totals.complimentary)} free entries recorded`, 46, 424, 10, muted);
  divider(411);

  text("Revenue by source", 46, 389, 15, dark, bold);
  text("Revenue allocation", 310, 389, 15, dark, bold);
  amountRow("Member entry fees", totals.memberRevenue, 360, 46, 283);
  amountRow("Non-member entry fees", totals.nonmemberRevenue, 334, 46, 283);
  amountRow("Total gross revenue", totals.gross, 308, 46, 283);
  amountRow("Session prizes", totals.sessionPayout, 360, 310, 566);
  amountRow("Season prize contributions", totals.seasonContribution, 334, 310, 566);
  amountRow("Total prize allocation", totals.totalPayout, 308, 310, 566);
  amountRow("Remaining revenue after prizes", totals.clubRevenue, 282, 310, 566);
  divider(259);

  text("Session report coverage", 46, 225, 15, dark, bold);
  text(`${count.format(totals.saved)} saved ${totals.saved === 1 ? "report" : "reports"}  /  ${count.format(totals.missing)} completed without a report`, 46, 200, 11, dark, bold);
  text("A player is counted once for each session attended.", 46, 183, 10, muted);
  if (totals.complimentaryUnrecorded) {
    text(`${count.format(totals.complimentaryUnrecorded)} saved ${totals.complimentaryUnrecorded === 1 ? "report has" : "reports have"} no free-player count.`, 46, 165, 10, muted);
  }
  if (totals.defaultPrizes) {
    text(`${count.format(totals.defaultPrizes)} saved ${totals.defaultPrizes === 1 ? "report uses" : "reports use"} the 15% default for at least one prize.`, 46, 147, 10, muted);
  }

  if (results) {
    const heading = results.complete ? "Season winner" : "Season leader";
    text(heading, 46, 124, 13, dark, bold);
    const leader = results.leader;
    text(leader
      ? fittedText(`${leader.name}  /  ${leader.wins} wins, ${leader.losses} losses`, 520, 11)
      : "No scored results available.", 46, 104, 11, muted);
  }

  function footer(number: number) {
    divider(82);
    text("Pickleball Kingdom  /  League reporting", 46, 62, 9, muted);
    text(String(number), 550, 62, 9, muted);
  }

  footer(1);

  const rows = reportableRevenueSessions(sessions);
  const rowsPerPage = 12;
  for (let start = 0; start < rows.length; start += rowsPerPage) {
    page = document.addPage([612, 792]);
    box(0, 678, 612, 114, dark);
    text("Session Breakdown", 46, 730, 27, white, bold);
    text(subtitle, 46, 702, 12, white);
    const columns = [
      ["Members", 196], ["Non-members", 271], ["Free", 307],
      ["Gross", 389], ["Session prize", 475], ["Season prize", 564],
    ] as const;
    const rightText = (value: string, right: number, y: number, size = 9, font = regular) =>
      text(value, right - font.widthOfTextAtSize(value, size), y, size, dark, font);
    text("Date / Session / Winner", 49, 646, 9, dark, bold);
    columns.forEach(([label, x]) => rightText(label, x, 646, 9, bold));
    divider(634);

    rows.slice(start, start + rowsPerPage).forEach((session, index) => {
      const y = 615 - index * 40;
      const report = session.league_session_revenue;
      if (index % 2 === 0) box(46, y - 23, 520, 38, rgb(0.95, 0.97, 0.96));
      text(`${session.event_date} / #${session.session_number}`, 49, y, 9, dark, bold);
      const winner = session.winner ? fittedText(session.winner, 119, 8) : "";
      if (winner) text(winner, 49, y - 14, 8, muted);
      else if (session.status === "complete") text("Winner unavailable", 49, y - 14, 8, muted);
      if (!report) {
        text("Revenue report missing", 181, y, 9, muted);
        if (session.recorded_session_prize_cents != null) {
          rightText(formatPrizeMoney(session.recorded_session_prize_cents) + "+", 475, y);
        }
        return;
      }
      const amounts = revenueForReport(report);
      const values = [
        count.format(report.member_count),
        count.format(report.nonmember_count),
        report.complimentary_count == null ? "n/a" : count.format(report.complimentary_count),
        formatPrizeMoney(amounts.gross),
        formatPrizeMoney(amounts.sessionPayout) + (report.session_prize_cents == null ? "*" : ""),
        formatPrizeMoney(amounts.seasonContribution) + (report.season_prize_cents == null ? "*" : ""),
      ];
      columns.forEach(([, x], i) => rightText(values[i], x, y));
    });
    text("* 15% default prize amount", 46, 107, 8, muted);
    text("n/a  Free player count unrecorded", 310, 107, 8, muted);
    if (rows.slice(start, start + rowsPerPage).some((session) =>
      !session.league_session_revenue && session.recorded_session_prize_cents != null
    )) {
      text("+ Recorded prize for a session without a revenue report. Excluded from summary totals.", 46, 93, 8, muted);
    }
    footer(document.getPageCount());
  }

  return new Uint8Array(await document.save()).buffer;
}
