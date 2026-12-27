import { PDFDocument } from "pdf-lib";
import { giftCertificateSaleDate, certificateNumber, certificateValue, type GiftCertificate } from "./gift-certificates";

const width = 540;
const height = 376;
const scale = 4;
const navy = "#12243b";
const gold = "#a37424";
const muted = "#40516c";

type TextBlock = { text: string; serif?: boolean };

function wrap(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const joined = line ? line + " " + word : word;
    if (context.measureText(joined).width <= maxWidth) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && context.measureText(line + character).width > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildGiftCertificatePdf(
  certificate: GiftCertificate,
  showPurchaser: boolean,
  logo: HTMLImageElement,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Certificate rendering is unavailable.");
  const ctx: CanvasRenderingContext2D = context;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  function text(value: string, x: number, y: number, font: string, color = navy) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }

  function rule(x: number, right: number, y: number, color: string) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  function details(blocks: TextBlock[], x: number, top: number, maxWidth: number, maxHeight: number, preferredSize: number) {
    let size = preferredSize;
    const font = (block: TextBlock) => block.serif ? `italic ${size}px Georgia, serif` : `${size}px Arial, sans-serif`;
    const layout = () => blocks.map(block => {
      ctx.font = font(block);
      return { ...block, lines: wrap(ctx!, block.text, maxWidth) };
    });
    const blockGap = blocks.length > 1 ? 4 : 0;
    let rows = layout();
    while (rows.reduce((total, block) => total + block.lines.length * (size + 3), 0)
      + blockGap * Math.max(0, blocks.length - 1) > maxHeight && size > 6) {
      size -= 0.5;
      rows = layout();
    }
    let y = top + size;
    for (const block of rows) {
      for (const line of block.lines) {
        text(line, x, y, font(block), block.serif ? muted : navy);
        y += size + 3;
      }
      y += blockGap;
    }
  }

  ctx.strokeStyle = navy;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(2, 2, width - 4, height - 4);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 0.7;
  ctx.strokeRect(7, 7, width - 14, height - 14);

  const logoHeight = 136 * logo.naturalHeight / logo.naturalWidth;
  ctx.drawImage(logo, 25, 23, 136, logoHeight);
  ctx.textAlign = "right";
  text("LYNNWOOD", 515, 53, "bold 12px Arial, sans-serif", gold);
  ctx.textAlign = "left";
  rule(25, 515, 85, gold);

  text("Gift Certificate", 25, 132, "bold 34px Georgia, serif");
  text(certificateValue(certificate.amount_cents), 25, 181, "bold 43px Georgia, serif");

  const personal: TextBlock[] = [];
  if (certificate.recipient) personal.push({ text: "Presented to " + certificate.recipient });
  if (certificate.gift_message) personal.push({ text: certificate.gift_message, serif: true });
  if (showPurchaser && certificate.purchaser) personal.push({ text: "Purchased by " + certificate.purchaser });
  details(personal, 25, 195, 332, 106, 14);

  ctx.strokeStyle = muted;
  ctx.lineWidth = 0.8;
  ctx.setLineDash([3, 3]);
  ctx.strokeRect(376, 144, 139, 93);
  ctx.setLineDash([]);
  ctx.textAlign = "center";
  text("CLUB STAMP REQUIRED", 445.5, 161, "bold 9px Arial, sans-serif", muted);
  ctx.textAlign = "left";
  text("Staff initials", 376, 255, "10px Arial, sans-serif", muted);
  rule(439, 515, 255, muted);

  rule(25, 515, 308, gold);
  text("CERTIFICATE", 25, 325, "bold 9px Arial, sans-serif", gold);
  text(certificate.podplay_receipt === "TRAINING-0000" ? "TEST-0001" : certificateNumber(certificate.certificate_number), 25, 342, "11px Arial, sans-serif");
  text("PODPLAY RECEIPT", 156, 325, "bold 9px Arial, sans-serif", gold);
  details([{ text: certificate.podplay_receipt ?? "Pending verification" }], 156, 331, 232, 34, 11);
  text("ISSUED", 408, 325, "bold 9px Arial, sans-serif", gold);
  text(giftCertificateSaleDate(certificate), 408, 342, "11px Arial, sans-serif");

  if (certificate.podplay_receipt === "TRAINING-0000") {
    ctx.save();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(12, 90, 516, 44);
    ctx.textAlign = "center";
    text("TRAINING ONLY — NOT VALID FOR REDEMPTION", 270, 118, "bold 17px Arial, sans-serif", "#b91c1c");
    ctx.restore();
  }
  const pdf = await PDFDocument.create();
  pdf.setTitle("Gift Certificate " + certificateNumber(certificate.certificate_number));
  const page = pdf.addPage([612, 792]);
  const art = await pdf.embedPng(canvas.toDataURL("image/png"));
  page.drawImage(art, { x: (612 - width) / 2, y: (792 - height) / 2, width, height });
  return new Uint8Array(await pdf.save()).buffer;
}
