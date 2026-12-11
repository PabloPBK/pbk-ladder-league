import Link from "next/link";
import { circuitPath } from "@/lib/data/circuit-import";
import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { readCircuitImport } from "@/lib/server/circuit";
import { isUuid } from "@/lib/data/league-listings";
import { CircuitReviewEditor } from "./review-editor";

export const dynamic = "force-dynamic";

function sourceReports(filename: string, data: string) {
  if (data.startsWith('{"primary":')) {
    const reports = JSON.parse(data) as Record<string, { filename: string; data: string }>;
    return [reports.primary, reports.supplemental];
  }
  return [{ filename, data }];
}

export default async function CircuitImportPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; page?: string; source?: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const message = await searchParams;
  const page = /^\d{1,6}$/.test(message.page ?? "") ? Math.max(1, Number(message.page)) : 1;
  const imported = await readCircuitImport(id, page, message.source === "1").catch((error: unknown) => {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Fcircuit-management%2F" + id);
    if (error instanceof Error && /permission|required|access_denied/i.test(error.message)) notFound();
    throw error;
  });
  if (!imported) notFound();
  return (
    <AppLayout title={imported.name} description={imported.filename + " · " + imported.status}
      backLink={{ href: circuitPath(imported.circuit), label: imported.circuit === "zz2" ? "ZZ2 Tournament Circuit" : "PNW MiLP Circuit" }}>
      <div className="mx-auto max-w-6xl space-y-4">
        {message.error && <p role="alert" className="rounded-lg bg-red-950 p-3 text-red-200">{message.error}</p>}
        {message.saved && !message.error && <p role="status" className="rounded-lg bg-emerald-950 p-3 text-emerald-200">Circuit changes saved.</p>}
        {imported.original_csv === null ? <Link prefetch={false} href={"?source=1&page=" + page} className="text-pbk-blue-light underline">Load original report</Link> : (
          <details className="rounded-lg border border-pbk-line bg-pbk-panel p-4" open>
            <summary className="cursor-pointer text-pbk-blue-light">Original report</summary>
            {sourceReports(imported.filename, imported.original_csv).map((report, index) => (
              <div key={index} className="mt-3">
                <p>{report.filename}</p>
                {report.data.startsWith("xlsx:")
                  ? <a className="underline" download={report.filename} href={"data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64," + report.data.slice(5)}>Download workbook</a>
                  : <pre className="mt-2 max-h-72 overflow-auto text-xs">{report.data}</pre>}
              </div>
            ))}
          </details>
        )}
        {imported.status === "draft" ? (
          <CircuitReviewEditor circuit={imported.circuit} id={id} event={imported.event_id} revision={imported.revision} teams={imported.teams}
            initial={imported.review} directory={imported.players} canEdit={imported.can_operate} canPublish={imported.can_manage} />
        ) : (
          <div className="overflow-auto rounded-xl border border-pbk-line bg-pbk-panel p-4">
            <h2 className="mb-3 text-lg font-bold">Published scoring snapshot</h2>
            <table className="w-full text-left text-sm">
              <thead><tr><th>Player</th><th>Division</th><th>Placement</th><th>Points</th><th>Best result</th></tr></thead>
              <tbody>
                {imported.published_results?.slice(0, 20).map((row, index) => (
                  <tr className="border-t border-pbk-line" key={index}>
                    <td className="py-2">{row.player_name}</td><td>{row.division}</td>
                    <td>{row.place}</td><td>{row.points}</td><td>{row.counted ? "Counted" : "Excluded"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(page > 1 || (imported.published_results?.length ?? 0) > 20) && <nav aria-label="Result pages" className="mt-4 flex gap-4 text-pbk-blue-light">
              {page > 1 && <Link prefetch={false} href={"?page=" + (page - 1)}>Previous</Link>}
              <span>Page {page}</span>
              {(imported.published_results?.length ?? 0) > 20 && <Link prefetch={false} href={"?page=" + (page + 1)}>Next</Link>}
            </nav>}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
