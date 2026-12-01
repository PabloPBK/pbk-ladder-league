import { PDFDocument, StandardFonts, grayscale, rgb, type PDFPage } from "pdf-lib";

export type CourtScoreSheetDetails = {
  leagueName: string;
  seasonName: string;
  sessionNumber: number;
  date: string;
  round: number;
  lastRound?: number;
  courts: number[];
};

export const maxPrintableCourts = 100;

export async function buildCourtScoreSheets(
  details: CourtScoreSheetDetails,
  logoBytes: ArrayBuffer | Uint8Array,
): Promise<ArrayBuffer> {
  const courts = [...new Set(details.courts)].sort((a, b) => a - b);
  if (!courts.length || courts.length > maxPrintableCourts ||
      courts.some((number) => !Number.isSafeInteger(number) || number < 1)) {
    throw new Error(`Choose between 1 and ${maxPrintableCourts} numbered courts.`);
  }

  const { round: firstRound, lastRound = firstRound } = details;
  const roundCount = lastRound - firstRound + 1;
  if (!Number.isSafeInteger(firstRound) || !Number.isSafeInteger(lastRound) ||
      firstRound < 1 || roundCount < 1 || roundCount > 30) {
    throw new Error("Choose a valid range of up to 30 rounds.");
  }

  const pdf = await PDFDocument.create();
  const roundLabel = roundCount === 1 ? `Round ${firstRound}` : `Rounds ${firstRound}-${lastRound}`;
  pdf.setTitle(`Court Score Sheets - ${details.date} - ${roundLabel}`);
  const logo = await pdf.embedPng(logoBytes);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  // Match the artwork and brand tokens used in PBK Operations.
  const blue = rgb(23 / 255, 81 / 255, 163 / 255);
  const gold = rgb(250 / 255, 226 / 255, 29 / 255);
  const ink = grayscale(0);
  const gray = grayscale(0.4);

  function drawSheet(page: PDFPage, court: number, round: number, top: number) {
    function text(value: string, x: number, offset: number, size = 10, emphasized = false, right = 580) {
      const printable = [...value.normalize("NFKC")]
        .map((character) => supported.has(character.codePointAt(0) ?? 0) ? character : "")
        .join("");
      const font = emphasized ? bold : regular;
      const fittedSize = Math.min(size, size * (right - x) / (font.widthOfTextAtSize(printable, size) || 1));
      page.drawText(printable, { x, y: top - offset, size: fittedSize, font, color: emphasized ? blue : ink });
    }

    function line(x1: number, x2: number, offset: number) {
      page.drawLine({ start: { x: x1, y: top - offset }, end: { x: x2, y: top - offset },
        color: gray, thickness: 0.6 });
    }

    function box(x: number, offset: number, size: number) {
      page.drawRectangle({ x, y: top - offset - size, width: size, height: size, borderColor: ink, borderWidth: 0.9 });
    }

    const logoSize = logo.scaleToFit(168, 60);
    page.drawImage(logo, { x: 578 - logoSize.width, y: top - logoSize.height, ...logoSize });
    text(details.leagueName, 34, 0, 12, true, 394);
    text(`Court ${court} / Round ${round}`, 34, 35, 26, true, 394);
    text(`${details.date}   |   ${details.seasonName} / Session ${details.sessionNumber}`, 34, 55, 12, false, 394);
    page.drawLine({ start: { x: 34, y: top - 68 }, end: { x: 578, y: top - 68 },
      color: gold, thickness: 2 });
    text("Score", 269, 88, 10, true);

    for (const [label, offset] of [["Even Team", 106], ["Odd Team", 207]] as const) {
      text(label, 34, offset, 15, true);
      text("Name", 34, offset + 31);
      line(70, 237, offset + 33);
      text("Name", 34, offset + 60);
      line(70, 237, offset + 62);
      box(257, offset - 3, 54);
    }

    text("Before the match", 346, 107, 11, true);
    text("Write both players' names for each team.", 346, 123);
    text("After the match", 346, 152, 11, true);
    text("Record both scores and initial the sheet.", 346, 168);
    text("Winners move up and split.", 346, 185);
    text("Losers move down and split.", 346, 199);
    text("Staff initials", 346, 231, 11, true);
    line(415, 574, 233);
    text("Reported to DUPR", 346, 260, 11, true);
    box(452, 247, 15);
    text("Byes / notes", 34, 314);
    line(103, 574, 316);
  }

  const slips = Array.from({ length: roundCount }, (_, index) => firstRound + index)
    .flatMap((round) => courts.map((court) => ({ court, round })));
  for (let index = 0; index < slips.length; index += 2) {
    const page = pdf.addPage([612, 792]);
    const firstSlip = slips[index];
    const secondSlip = slips[index + 1];
    drawSheet(page, firstSlip.court, firstSlip.round, 747);
    if (secondSlip) {
      page.drawLine({ start: { x: 31, y: 396 }, end: { x: 581, y: 396 },
        color: gray, thickness: 0.8, dashArray: [4, 3] });
      drawSheet(page, secondSlip.court, secondSlip.round, 351);
    }
  }

  return new Uint8Array(await pdf.save()).buffer;
}
