import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { buildCourtScoreSheets } from "../lib/data/court-score-sheet-pdf";

const logo = readFileSync(new URL("../public/pbk-logo.png", import.meta.url));

const session = { leagueName: "DUPR $$$ League", seasonName: "Season 6",
  sessionNumber: 1, date: "2026-12-05", round: 3 };

test("court score sheets use half-page slips on US Letter with room for the final odd court", async () => {
  for (const [courts, pages] of [
    [[1], 1],
    [[2, 1], 1],
    [[11, 2, 7], 2],
    [[11, 2, 7, 2], 2],
  ] as const) {
    const pdf = await PDFDocument.load(await buildCourtScoreSheets({ ...session, courts: [...courts] }, logo));
    assert.equal(pdf.getPageCount(), pages);
    assert.equal(pdf.getTitle(), "Court Score Sheets - 2026-12-05 - Round 3");
    for (const page of pdf.getPages()) {
      assert.deepEqual(page.getSize(), { width: 612, height: 792 });
      assert.ok(page.node.Resources()?.has(PDFName.of("XObject")), "the PBK logo is embedded");
    }
  }
});

test("court score sheets reject empty and invalid court lists", async () => {
  for (const courts of [[], [0], [-1], [1.5], [NaN]]) {
    await assert.rejects(buildCourtScoreSheets({ ...session, courts }, logo), /numbered courts/);
  }
});

test("a six-round packet fills both halves of every page in round and court order", async () => {
  const pdf = await PDFDocument.load(await buildCourtScoreSheets({
    ...session, round: 1, lastRound: 6, courts: [1, 2, 3],
  }, logo));
  assert.equal(pdf.getPageCount(), 9);
  assert.equal(pdf.getTitle(), "Court Score Sheets - 2026-12-05 - Rounds 1-6");

  const expected = Array.from({ length: 6 }, (_, roundIndex) =>
    [1, 2, 3].map((court) => `Court ${court} / Round ${roundIndex + 1}`)).flat();
  for (const [pageIndex, page] of pdf.getPages().entries()) {
    assert.deepEqual(page.getSize(), { width: 612, height: 792 });
    const { Contents } = page.node.normalizedEntries();
    const content = Contents?.asArray()
      .map((reference) => pdf.context.lookup(reference))
      .filter((stream) => stream instanceof PDFRawStream)
      .map((stream) => Buffer.from(decodePDFRawStream(stream).decode()).toString())
      .join("\n") ?? "";
    const headings = [...content.matchAll(/<([\dA-F]+)> Tj/g)]
      .map(([, hex]) => Buffer.from(hex, "hex").toString())
      .filter((value) => value.startsWith("Court "));
    assert.deepEqual(headings, expected.slice(pageIndex * 2, pageIndex * 2 + 2));
    assert.equal([...content.matchAll(/ Do$/gm)].length, 2, "each slip draws the PBK logo");
  }
});
