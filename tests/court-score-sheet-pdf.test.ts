import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PDFDocument, PDFName } from "pdf-lib";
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
