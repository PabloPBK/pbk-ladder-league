import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { categoryFontBase64 } from "./category-font.js";

// One US Letter landscape page for each board. Nothing from the question or
// answer bank is written into the PDF: only saved category names and point values.
const palette = {
  ink: rgb(.10, .16, .17), muted: rgb(.31, .36, .37),
  line: rgb(.43, .48, .48), soft: rgb(.91, .94, .93),
  green: rgb(.10, .25, .24), white: rgb(1, 1, 1),
};

function wrapText(text, font, size, width) {
  const result = [];
  let line = "";
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? line + " " + word : word;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate; continue;
    }
    if (line) result.push(line);
    line = "";
    // Also wrap a long uninterrupted category name.
    for (const char of word) {
      if (line && font.widthOfTextAtSize(line + char, size) > width) {
        result.push(line); line = char;
      } else line += char;
    }
  }
  if (line) result.push(line);
  return result;
}

export async function makeAnswerSheets(game, selection = "all") {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Family Game Night - Answer Sheets");
  pdf.setCreator("Family Game Night");
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const categoryFont = await pdf.embedFont(Buffer.from(categoryFontBase64, "base64"), { subset: false, features: { liga: false, clig: false } });
  const supported = new Set(categoryFont.getCharacterSet());
  const rounds = selection === "1" ? [0] : selection === "2" ? [1] : [0, 1];
  for (const round of rounds) {
    const categoryNames = game.categories[round].map(c => c.name);
    if (categoryNames.length !== 5) throw Error("The board must have five categories.");
    for (const name of categoryNames) {
      if ([...name].some(c => !supported.has(c.codePointAt(0)) && !/\s/.test(c))) {
        throw Error("A category contains a character not supported by the PDF font. Use Print sheets instead to preserve that character.");
      }
    }
    const page = pdf.addPage([792, 612]);
    const W = 792, H = 612, margin = 30, right = W - margin, width = W - 2 * margin;
    const text = (s, x, y, size = 11, font = regular, color = palette.ink) =>
      page.drawText(s, { x, y, size, font, color });
    const center = (s, x, w, y, size = 11, font = regular, color = palette.ink) =>
      text(s, x + (w - font.widthOfTextAtSize(s, size)) / 2, y, size, font, color);
    const rule = (x1, y1, x2, y2, color = palette.line, thickness = .65) =>
      page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, color, thickness });
    const box = (x, y, w, h, fill) =>
      page.drawRectangle({ x, y, width: w, height: h, color: fill, borderColor: palette.line, borderWidth: .65 });

    text("FAMILY GAME NIGHT", margin, H - 38, 11, bold, palette.green);
    text(round === 0 ? "Round 1 - Jeopardy" : "Round 2 - Double Jeopardy", margin, H - 64, 23, bold);
    const label = "Name / Team:";
    text(label, 490, H - 60, 12, bold);
    rule(570, H - 63, right, H - 63);
    text("Write each answer in the matching category and point-value box. Grade after the round.", margin, H - 85, 11, regular, palette.muted);

    const top = H - 100, headerH = 52, rowH = round === 0 ? 69 : 58, pointW = 65;
    const colW = (width - pointW) / 5;
    box(margin, top - headerH, pointW, headerH, palette.soft);
    center("POINTS", margin, pointW, top - 30, 10, bold, palette.green);
    for (let c = 0; c < 5; c++) {
      const x = margin + pointW + c * colW;
      box(x, top - headerH, colW, headerH, palette.soft);
      let size = 12, lines = wrapText(categoryNames[c], categoryFont, size, colW - 14);
      while (lines.length * (size + 2) > headerH - 8 && size > 8) {
        size -= .5; lines = wrapText(categoryNames[c], categoryFont, size, colW - 14);
      }
      const step = size + 2;
      lines.forEach((line, i) => center(line, x, colW, top - headerH / 2 + (lines.length - 1) * step / 2 - size * .36 - i * step, size, categoryFont, palette.green));
    }
    for (let n = 0; n < 5; n++) {
      const y = top - headerH - (n + 1) * rowH;
      const val = (n + 1) * 100 * (round + 1);
      box(margin, y, pointW, rowH, rgb(.975, .98, .98));
      center(val.toLocaleString("en-US"), margin, pointW, y + rowH / 2 - 5, 14, bold, palette.green);
      for (let c = 0; c < 5; c++) {
        const x = margin + pointW + c * colW;
        box(x, y, colW, rowH, palette.white);
        rule(x + 10, y + 15, x + colW - 10, y + 15, rgb(.79,.82,.82), .5);
        rule(x + 10, y + 34, x + colW - 10, y + 34, rgb(.79,.82,.82), .5);
      }
    }
    const bottom = top - headerH - 5 * rowH;
    const totalY = bottom - 23;
    text("Round total:", margin, totalY, 11, bold);
    rule(margin + 79, totalY - 3, margin + 230, totalY - 3);
    text(round === 0 ? "Maximum: 7,500 points" : "Maximum: 15,000 points", right - 155, totalY, 10, regular, palette.muted);

    if (round === 1) {
      const fy = totalY - 26;
      rule(margin, fy + 12, right, fy + 12);
      text("FINAL JEOPARDY", margin, fy - 2, 13, bold, palette.green);
      text("Wager:", 195, fy - 2, 11, bold);
      rule(240, fy - 5, 355, fy - 5);
      text("Final score:", 480, fy - 2, 11, bold);
      rule(549, fy - 5, right, fy - 5);
      text("Answer:", margin, fy - 25, 11, bold);
      rule(margin + 57, fy - 28, right, fy - 28);
      rule(margin + 57, fy - 46, right, fy - 46);
      // Do not print the Final category: players should see it only when the host reveals it.
    }
    rule(margin, 25, right, 25, rgb(.78, .83, .82), .5);
    text("One sheet per player or team", margin, 12, 9, regular, palette.muted);
    text("Round " + (round + 1) + " of 2", right - 61, 12, 9, regular, palette.muted);
  }
  return pdf.save();
}

// One printable US Letter page; the host provides the music separately.
export async function makeSongAnswerSheet() {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Guess the Song - Answer Sheet");
  const page = pdf.addPage([612, 792]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const draw = (value,x,y,size=12,font=regular,color=palette.ink) =>
    page.drawText(value,{x,y,size,font,color});
  const line = (x,y,end) => page.drawLine({start:{x,y},end:{x:end,y},color:palette.line,thickness:.7});
  draw("FAMILY GAME NIGHT",42,751,11,bold,palette.green);
  draw("Guess the Song",42,714,32,bold);
  draw("Write the song title. Each correct title earns 1 chip.",42,684,13);
  draw("Each chip lets your team choose up to 3 Jeopardy questions.",42,665,12);
  draw("Team / Player:",42,630,13,bold);
  line(142,626,570);
  draw("SONG TITLE",77,598,10,bold,palette.muted);
  for(let i=0;i<15;i++){
    const y=568-i*30;
    draw(String(i+1).padStart(2,"0")+".",42,y,12,bold);
    line(77,y-4,570);
  }
  line(42,116,570);
  draw("Correct answers:",42,91,12,bold);
  line(147,88,253);
  draw("Chips earned:",330,91,12,bold);
  line(423,88,570);
  return pdf.save();
}
