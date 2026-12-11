import "server-only";
import { unzipSync } from "fflate";
import readXlsxFile, { readSheetNames } from "read-excel-file/node";
import { isZz2ResultsHeader, parseZz2Results } from "@/lib/data/zz2-circuit-import";

export async function readZz2Workbook(bytes: Buffer) {
  try {
    let total = 0;
    let parts = 0;
    unzipSync(bytes, { filter: ({ originalSize }) => {
      total += originalSize;
      if (++parts > 256 || total > 12_000_000) throw new Error("The workbook expands beyond the supported size.");
      return false;
    } });
    const sheets = await readSheetNames(bytes);
    if (sheets.length > 24) throw new Error("Too many worksheets.");
    const candidates: string[][][] = [];
    for (const sheet of sheets) {
      if (/orders|payments|refunds/i.test(sheet)) continue;
      const rows = (await readXlsxFile(bytes, { sheet })).map((row) => row.map((cell) =>
        cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell ?? "")));
      if (rows.some(isZz2ResultsHeader)) candidates.push(rows);
    }
    if (!candidates.length) throw new Error("No tabular standings or doubles roster sheet was found. The visual participant and order reports are insufficient.");
    if (candidates.length > 1) throw new Error("Keep one standings or roster worksheet per workbook to prevent duplicate results.");
    return parseZz2Results(candidates[0]);
  } catch (error) {
    throw new Error("Unable to import this Excel report. " + (error instanceof Error ? error.message : ""));
  }
}
