import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { publicMilpStandings, readCircuitHub } from "@/lib/server/circuit";
import { circuitMoney } from "@/zz2-site/lib/circuit-standings";
import { designateCircuitTournament, saveCircuitContribution, saveCircuitSettings, uploadCircuitResults } from "./actions";

export const dynamic = "force-dynamic";

const panel = "space-y-4 rounded-xl border border-pbk-line bg-pbk-panel p-5";
const field = "min-h-10 w-full rounded-md border border-pbk-line bg-pbk-background px-3 py-2 text-white";
const action = "rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink";
const label = "grid gap-1 text-sm font-semibold";

export default async function CircuitManagement({ searchParams }: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  const [message, report] = await Promise.all([
    searchParams,
    readCircuitHub().catch((error: unknown) => {
      if (error instanceof Error && error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Fcircuit-management");
      if (error instanceof Error && /permission|required|access_denied/i.test(error.message)) notFound();
      throw error;
    }),
  ]);
  const standings = await publicMilpStandings().catch(() => null);
  const eligible = report.tournaments.filter((event) => event.eligible && !event.event_id);
  const designated = report.tournaments.filter((event) => event.event_id);
  return (
    <AppLayout title="Circuit Management" backLink={{ href: "/", label: "Operations Hub" }}
      description="Manage the 2027 PNW MiLP Circuit from results review through public standings.">
      <div className="mx-auto max-w-6xl space-y-5">
        <nav aria-label="Circuit administration" className="flex flex-wrap gap-4 text-sm text-pbk-blue-light">
          <a href="#milp">MiLP Circuit</a>
          <a href="#import-results">Import Results</a>
          <a href="#history">Import History</a>
          {report.can_manage && <a href="#prize-pool">Prize Pool</a>}
          {report.is_owner && <a href="#settings">Circuit Settings</a>}
          <Link href="https://zz2pickleball.com/milp/standings">Championship Standings</Link>
        </nav>
        {message.error && <p role="alert" className="rounded-lg bg-red-950 p-3 text-red-200">{message.error}</p>}
        {message.saved && !message.error && <p role="status" className="rounded-lg bg-emerald-950 p-3 text-emerald-200">Circuit changes saved.</p>}

        <section id="milp" className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold">2027 PNW MiLP Circuit</h2>
              <p className="text-sm text-pbk-muted">Road to Regionals</p>
            </div>
            <span className="text-sm text-pbk-muted">ZZ2 Tournament Circuit · Phase 2</span>
          </div>
          <div className="flex flex-wrap gap-x-10 gap-y-3">
            <p>Approved prize pool <strong className="ml-2 text-pbk-gold">{standings ? circuitMoney(standings.current_cents) : "Unavailable"}</strong></p>
            {report.projected_cents !== null &&
              <p>Projected with pending contributions in your facilities <strong className="ml-2">{circuitMoney(report.projected_cents)}</strong></p>}
          </div>
          {report.can_manage && (
            <form action={designateCircuitTournament} className="flex flex-wrap items-end gap-3">
              <label className={label}>Designate a MiLP tournament
                <select name="tournament" required disabled={!eligible.length} className={field} defaultValue="">
                  <option value="" disabled>{eligible.length ? "Choose a tournament" : "No eligible tournaments available"}</option>
                  {eligible.map((event) => <option key={event.id} value={event.id}>{event.name} · {event.date}</option>)}
                </select>
              </label>
              <button className={action + " disabled:opacity-50"} disabled={!eligible.length}>Designate tournament</button>
            </form>
          )}
        </section>

        <section id="import-results" className={panel}>
          <h2 className="text-xl font-bold">Import Results</h2>
          <p className="text-sm text-pbk-muted">Upload the final standings export for the tournament dates. Review participation, match players and verify championship classifications before publishing.</p>
          {report.can_operate && designated.some((event) => event.eligible) ? (
            <form action={uploadCircuitResults} className="flex flex-wrap items-end gap-3">
              <label className={label}>Circuit tournament
                <select name="event" required className={field} defaultValue="">
                  <option value="" disabled>Choose a designated tournament</option>
                  {designated.filter((event) => event.eligible).map((event) => <option key={event.id} value={event.event_id!}>{event.name} · {event.date}</option>)}
                </select>
              </label>
              <label className={label}>Team Event Final Standings CSV
                <input name="csv" type="file" accept=".csv,text/csv" required className={field} />
              </label>
              <button className={action}>Upload and review</button>
            </form>
          ) : <p className="text-sm text-pbk-muted">A designated tournament and publishing access are required to upload results.</p>}
        </section>

        <section id="history" className={panel}>
          <h2 className="text-xl font-bold">Import History</h2>
          {designated.length === 0 && <p className="text-pbk-muted">There are no designated tournaments in your facilities.</p>}
          {designated.map((event) => (
            <details key={event.id} className="rounded-lg border border-pbk-line p-4">
              <summary className="cursor-pointer font-semibold">{event.name} · {event.date}</summary>
              {event.imports.length ? <ul className="mt-3 space-y-2">
                {event.imports.map((item) => (
                  <li key={item.id}>
                    <Link className="text-pbk-blue-light underline" href={"/admin/circuit-management/" + item.id}>{item.filename}</Link>
                    <span className="ml-2 capitalize text-pbk-muted">{item.status} · {item.created_at.slice(0, 10)}</span>
                  </li>
                ))}
              </ul> : <p className="mt-3 text-pbk-muted">No imports yet.</p>}
              {!!event.activity?.length && (
                <details className="mt-3">
                  <summary className="cursor-pointer">Recent audit history</summary>
                  <ul className="mt-2 space-y-2 text-sm">
                    {event.activity.map((entry) => (
                      <li key={entry.id}>
                        <strong className="capitalize">{entry.action}</strong> · {entry.created_at.replace("T", " ").slice(0, 16)} UTC
                        <details className="ml-3 inline-block align-top">
                          <summary className="cursor-pointer text-pbk-blue-light">Details</summary>
                          <pre className="mt-2 whitespace-pre-wrap break-all text-xs text-pbk-muted">{JSON.stringify({ recorded_by: entry.actor_id, ...entry.detail }, null, 2)}</pre>
                        </details>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </details>
          ))}
        </section>

        {report.can_manage && (
          <section id="prize-pool" className={panel}>
            <h2 className="text-xl font-bold">Prize Pool Management</h2>
            <p className="text-sm text-pbk-muted">2027 starting pool {circuitMoney(report.season.starting_cents)}. Approve contributions independently of publishing results.</p>
            {designated.filter((event) => event.eligible).map((event) => (
              <details key={event.id} className="rounded-lg border border-pbk-line p-4">
                <summary className="cursor-pointer font-semibold">{event.name} · {event.contribution ? circuitMoney(event.contribution.cents) + " " + event.contribution.status : "No contribution"}</summary>
                <form action={saveCircuitContribution} className="mt-4 grid gap-3 md:grid-cols-3">
                  <input type="hidden" name="event" value={event.event_id!} />
                  <input type="hidden" name="revision" value={event.contribution?.revision ?? 0} />
                  <label className={label}>Contribution (USD)
                    <input className={field} name="amount" type="number" min="0" max="1000000" step="0.01" required
                      defaultValue={event.contribution ? (event.contribution.cents / 100).toFixed(2) : ""} />
                  </label>
                  <label className={label}>Approval
                    <select name="status" className={field} defaultValue={event.contribution?.status ?? "pending"}>
                      <option value="pending">Pending</option><option value="approved">Approved</option>
                    </select>
                  </label>
                  <label className={label}>Private notes
                    <input name="notes" maxLength={2000} defaultValue={event.contribution?.notes ?? ""} className={field} />
                  </label>
                  <button className={action}>Save contribution</button>
                </form>
              </details>
            ))}
            {!designated.length && <p className="text-pbk-muted">Designate a tournament before recording a contribution.</p>}
          </section>
        )}

        {report.is_owner && (
          <section id="settings" className={panel}>
            <h2 className="text-xl font-bold">Circuit Settings</h2>
            <p className="text-sm text-pbk-muted">Record proposals for approval. These settings have no effect on published results or payouts.</p>
            <form action={saveCircuitSettings} className="space-y-3">
              {[
                ["tie_breakers", "Championship tie-breakers"],
                ["prize_distribution", "Prize distribution"],
                ["regional_qualification", "Regional qualifications"],
              ].map(([key, title]) => <label className={label} key={key}>{title}
                <textarea name={key} maxLength={1500} className={field} defaultValue={report.season.proposed_rules?.[key] ?? ""} />
              </label>)}
              <button className={action}>Save proposals</button>
            </form>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
