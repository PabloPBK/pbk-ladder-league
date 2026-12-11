import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { readCircuitImport } from "@/lib/server/circuit";
import { isUuid } from "@/lib/data/league-listings";
import { CircuitReviewEditor } from "./review-editor";

export const dynamic = "force-dynamic";

export default async function CircuitImportPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [message, imported] = await Promise.all([searchParams, readCircuitImport(id).catch((error: unknown) => {
    if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Fcircuit-management%2F" + id);
    if (error instanceof Error && /permission|required|access_denied/i.test(error.message)) notFound();
    throw error;
  })]);
  if (!imported) notFound();
  return (
    <AppLayout title={imported.name} description={imported.filename + " · " + imported.status}
      backLink={{ href: "/admin/circuit-management", label: "Circuit Management" }}>
      <div className="mx-auto max-w-6xl space-y-4">
        {message.error && <p role="alert" className="rounded-lg bg-red-950 p-3 text-red-200">{message.error}</p>}
        {message.saved && !message.error && <p role="status" className="rounded-lg bg-emerald-950 p-3 text-emerald-200">Circuit changes saved.</p>}
        <details className="rounded-lg border border-pbk-line bg-pbk-panel p-4">
          <summary className="cursor-pointer text-pbk-blue-light">Original CSV</summary>
          <pre className="mt-3 max-h-72 overflow-auto text-xs">{imported.original_csv}</pre>
        </details>
        {imported.status === "draft" ? (
          <CircuitReviewEditor id={id} event={imported.event_id} revision={imported.revision} teams={imported.teams}
            initial={imported.review} directory={imported.players} canEdit={imported.can_operate} canPublish={imported.can_manage} />
        ) : (
          <div className="overflow-auto rounded-xl border border-pbk-line bg-pbk-panel p-4">
            <h2 className="mb-3 text-lg font-bold">Published scoring snapshot</h2>
            <table className="w-full text-left text-sm">
              <thead><tr><th>Player</th><th>Division</th><th>Placement</th><th>Points</th><th>Best result</th></tr></thead>
              <tbody>
                {imported.published_results?.map((row, index) => (
                  <tr className="border-t border-pbk-line" key={index}>
                    <td className="py-2">{row.player_name}</td><td>{row.division}</td>
                    <td>{row.place}</td><td>{row.points}</td><td>{row.counted ? "Counted" : "Excluded"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
