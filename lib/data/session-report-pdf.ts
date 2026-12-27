import { PDFDocument, StandardFonts, grayscale, rgb, type PDFFont } from "pdf-lib";
import type { SessionReport } from "./session-report";

const pageSize: [number, number] = [612, 792];
const margin = 36;
const contentWidth = pageSize[0] - 2 * margin;
const fontSize = 10;
const lineHeight = 13;

const columnWidths: Record<number, number[]> = {
  2: [0.24, 0.76],
  5: [0.10, 0.35, 0.10, 0.35, 0.10],
  6: [0.08, 0.26, 0.08, 0.26, 0.08, 0.24],
  8: [0.08, 0.39, 0.07, 0.09, 0.09, 0.09, 0.09, 0.10],
};

export async function buildSessionPdf(report: SessionReport, brandLogo?: ArrayBuffer): Promise<ArrayBuffer> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(report.filename);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(normal.getCharacterSet());
  const canvas = typeof document === "undefined" ? null : document.createElement("canvas");
  const context = canvas?.getContext("2d");
  let page = pdf.addPage(pageSize);
  let y = pageSize[1] - margin;

  function supports(text: string) {
    return Array.from(text).every((character) => supported.has(character.codePointAt(0)!));
  }

  function safeText(text: string) {
    return Array.from(text, (character) => supports(character) ? character : "?").join("");
  }

  function measure(text: string, font: PDFFont) {
    if (!supports(text) && context) {
      context.font = `${font === bold ? "bold " : ""}${fontSize}px Arial, sans-serif`;
      return context.measureText(text).width;
    }
    return font.widthOfTextAtSize(safeText(text), fontSize);
  }

  function wrap(value: string, width: number, font: PDFFont) {
    const lines: string[] = [];
    const paragraphs = value.normalize("NFC").replaceAll("−", "-").split(/\r?\n/);
    for (const paragraph of paragraphs) {
      let line = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        const combined = line ? `${line} ${word}` : word;
        if (measure(combined, font) <= width) {
          line = combined;
          continue;
        }
        if (line) lines.push(line);
        line = "";
        for (const character of word) {
          if (line && measure(line + character, font) > width) {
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

  async function drawText(text: string, x: number, baseline: number, font: PDFFont) {
    if (!text) return;
    if (supports(text) || !canvas || !context) {
      page.drawText(safeText(text), { x, y: baseline, font, size: fontSize });
      return;
    }

    const width = Math.ceil(measure(text, font)) + 2;
    const height = 14;
    canvas.width = width * 3;
    canvas.height = height * 3;
    context.scale(3, 3);
    context.font = `${font === bold ? "bold " : ""}${fontSize}px Arial, sans-serif`;
    context.fillText(text, 0, 10);
    const image = await pdf.embedPng(canvas.toDataURL("image/png"));
    page.drawImage(image, { x, y: baseline - 4, width, height });
  }

  function nextPage() {
    page = pdf.addPage(pageSize);
    y = pageSize[1] - margin;
  }

  function heading(title: string, size: number) {
    page.drawText(safeText(title), { x: margin, y: y - size, font: bold, size });
    y -= size + 8;
  }

  if (brandLogo) {
    const logo = await pdf.embedPng(brandLogo);
    const size = logo.scaleToFit(125, 40);
    page.drawImage(logo, { x: margin, y: y - size.height, ...size });
    y -= size.height + 12;
    page.drawLine({
      start: { x: margin, y }, end: { x: pageSize[0] - margin, y },
      thickness: 1, color: rgb(0.67, 0.46, 0.11),
    });
    y -= 10;
  }
  heading(report.title, 19);
  for (const { title, headers, rows, notes, worksheet, columnWidths: sectionWidths } of report.sections) {
    const widths = headers?.map((_, index) => contentWidth *
      (sectionWidths?.[index] ?? (headers[0] === "Player" ? [0.36, 0.14, 0.16, 0.19, 0.15][index] :
        columnWidths[headers.length]?.[index] ?? 1 / headers.length))) ?? [];
    const rowLines = (cells: (string | number | null)[], font: PDFFont) =>
      cells.map((cell, index) => wrap(String(cell ?? ""), widths[index] - 8, font));
    const heightOf = (lines: string[][]) => Math.max(worksheet ? 24 : 0,
      Math.max(...lines.map((cell) => cell.length)) * lineHeight + 6);

    async function drawRow(lines: string[][], font: PDFFont) {
      const height = heightOf(lines);
      let x = margin;
      for (const [index, cell] of lines.entries()) {
        const width = widths[index];
        page.drawRectangle({
          x, y: y - height, width, height, borderWidth: 0.35, borderColor: grayscale(0.45),
        });
        for (const [lineNumber, line] of cell.entries()) {
          await drawText(line, x + 4, y - 13 - lineNumber * lineHeight, font);
        }
        x += width;
      }
      y -= height;
    }

    const headerLines = headers ? rowLines(headers, bold) : null;
    const bodyLines = rows?.map((row) => rowLines(row, normal)) ?? [];
    const firstRowHeight = bodyLines.length ? heightOf(bodyLines[0]) : 0;
    if ((worksheet && y < pageSize[1] - margin) ||
        y - margin < 30 + (headerLines ? heightOf(headerLines) : 0) + firstRowHeight) nextPage();
    heading(title, 13);
    if (headerLines) await drawRow(headerLines, bold);
    for (const lines of bodyLines) {
      if (y - heightOf(lines) < margin) {
        nextPage();
        heading(`${title} (continued)`, 11);
        if (headerLines) await drawRow(headerLines, bold);
      }
      await drawRow(lines, normal);
    }
    for (const note of notes ?? []) {
      for (const line of wrap(note, contentWidth, normal)) {
        if (y - lineHeight < margin) nextPage();
        await drawText(line, margin, y - fontSize, normal);
        y -= lineHeight;
      }
      y -= 3;
    }
    y -= 13;
  }

  return new Uint8Array(await pdf.save()).buffer;
}
