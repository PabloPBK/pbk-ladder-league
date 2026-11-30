import { PDFDocument, StandardFonts, grayscale, type PDFPage } from "pdf-lib";

export type CourtScoreSheetDetails = {
  leagueName: string;
  seasonName: string;
  sessionNumber: number;
  date: string;
  round: number;
  courts: number[];
};

export const maxPrintableCourts = 100;

export async function buildCourtScoreSheets(details: CourtScoreSheetDetails): Promise<ArrayBuffer> {
  const courts = [...new Set(details.courts)].sort((a, b) => a - b);
  if (!courts.length || courts.length > maxPrintableCourts ||
      courts.some((number) => !Number.isSafeInteger(number) || number < 1)) {
    throw new Error(`Choose between 1 and ${maxPrintableCourts} numbered courts.`);
  }

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Court Score Sheets - ${details.date} - Round ${details.round}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const ink = grayscale(0);
  const gray = grayscale(0.4);

  function drawSheet(page: PDFPage, court: number, top: number) {
    function text(value: string, x: number, offset: number, size = 10, emphasized = false) {
      const printable = [...value.normalize("NFKC")]
        .map((character) => supported.has(character.codePointAt(0) ?? 0) ? character : "")
        .join("");
      const font = emphasized ? bold : regular;
      const fittedSize = Math.min(size, size * (580 - x) / (font.widthOfTextAtSize(printable, size) || 1));
      page.drawText(printable, { x, y: top - offset, size: fittedSize, font, color: ink });
    }

    function line(x1: number, x2: number, offset: number) {
      page.drawLine({ start: { x: x1, y: top - offset }, end: { x: x2, y: top - offset },
        color: gray, thickness: 0.6 });
    }

    function box(x: number, offset: number, size: number) {
      page.drawRectangle({ x, y: top - offset - size, width: size, height: size, borderColor: ink, borderWidth: 0.9 });
    }

    text(details.leagueName, 34, 0, 12, true);
    text(`Court ${court} / Round ${details.round}`, 34, 35, 26, true);
    text(`${details.date}   |   ${details.seasonName} / Session ${details.sessionNumber}`, 34, 55, 12);
    line(34, 578, 66);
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

  for (let index = 0; index < courts.length; index += 2) {
    const page = pdf.addPage([612, 792]);
    drawSheet(page, courts[index], 747);
    if (index + 1 < courts.length) {
      page.drawLine({ start: { x: 31, y: 396 }, end: { x: 581, y: 396 },
        color: gray, thickness: 0.8, dashArray: [4, 3] });
      drawSheet(page, courts[index + 1], 351);
    }
  }

  return new Uint8Array(await pdf.save()).buffer;
}
