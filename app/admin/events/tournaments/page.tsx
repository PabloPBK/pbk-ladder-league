"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  circuitScheduleByYear, matchesTournamentClassification, tournamentClassifications, tournamentGroups, tournamentHasEnded,
  type TournamentClassification,
} from "@/lib/data/tournaments";
import { tournamentRegistrationLabels, type TournamentRegistrationStatus } from "@/zz2-site/lib/tournament-contract";

type Tournament = {
  id: string;
  name: string;
  facility_id: string | null;
  status: string;
  registration_status: TournamentRegistrationStatus;
  is_milp: boolean;
  is_zz2_circuit: boolean;
  is_moneyball: boolean;
  archived_at: string | null;
  public_registration_seen: boolean;
  start_date: string;
  end_date: string;
  publish_zz2: boolean;
  tournament_facilities: { name: string; time_zone: string } | null;
  destinations: { id: string; name: string; is_connected: boolean }[];
};
type Dashboard = {
  tournaments: Tournament[];
  facilities: { id: string; name: string }[];
  canManage: boolean;
  target: "production" | "sandbox" | null;
};

const sections = [
  { key: "drafts", label: "Draft Tournaments", empty: "No drafts for this facility." },
  { key: "upcoming", label: "Upcoming Tournaments", empty: "No upcoming tournaments for this facility." },
  { key: "published", label: "Published Tournaments", empty: "No published tournaments for this facility." },
  { key: "past", label: "Past Tournaments", empty: "No past tournaments for this facility." },
  { key: "archived", label: "Archived Tournaments", empty: "No archived tournaments for this facility." },
] as const;

type TournamentAction = "publish" | "unpublish" | "delete" | "archive" | "restore" | "complete" | "cancel";

const actionOutcomes = {
  publish: "published",
  unpublish: "unpublished",
  delete: "deleted",
  archive: "archived",
  restore: "restored",
  complete: "marked completed",
  cancel: "cancelled",
} satisfies Record<TournamentAction, string>;

const actionStyle = "rounded-lg border border-zinc-600 px-4 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50";

export default function TournamentManagementPage() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [facility, setFacility] = useState("");
  const [classification, setClassification] = useState<TournamentClassification>("all");
  const [group, setGroup] = useState<typeof sections[number]["key"] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const tournaments = dashboard?.tournaments ?? [];
  const groups = tournamentGroups(tournaments.filter(event => matchesTournamentClassification(event, classification)), facility);
  const circuitYears = circuitScheduleByYear(tournaments, facility);
  const displayedSections = sections.filter(section => group ? section.key === group : section.key !== "published");
  const target = dashboard?.target;
  const destination = target === "sandbox" ? "ZZ2 Sandbox" : "ZZ2 Pickleball";

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/tournaments", { cache: "no-store", signal: controller.signal })
      .then(async response => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Unable to load tournaments.");
        if (!controller.signal.aborted) {
          setDashboard(body);
          setLoadError("");
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Unable to load tournaments.");
      });
    return () => controller.abort();
  }, []);

  async function changeTournament(tournament: Tournament, action: TournamentAction) {
    if (busyId) return;
    if (action === "delete") {
      const publicNotice = tournament.status === "published"
        ? " This will also remove the event from connected public websites."
        : "";
      if (!window.confirm(`Permanently delete “${tournament.name}”?${publicNotice}`)) return;
    }
    if (action === "publish" && !window.confirm(`Publish ${tournament.name} to ${destination}?`)) return;
    if (action === "cancel" && !window.confirm(`Mark “${tournament.name}” as cancelled? This removes it from public listings.`)) return;

    setBusyId(tournament.id);
    setNotice("");
    setActionError("");
    try {
      const url = `/api/tournaments/${tournament.id}`;
      let response: Response;
      if (action === "delete") {
        response = await fetch(`${url}?expectedStatus=${tournament.status}`, { method: "DELETE" });
      } else {
        const publication = action === "publish" || action === "unpublish";
        response = await fetch(`${url}/${publication ? "publish" : "lifecycle"}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(publication ? { publish: action === "publish" } : { action }),
        });
      }
      const result = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(result?.error || "Unable to save the tournament change.");
      setDashboard(previous => previous && {
        ...previous,
        tournaments: action === "delete"
          ? previous.tournaments.filter(row => row.id !== tournament.id)
          : previous.tournaments.map(row => row.id === tournament.id ? { ...row, ...result.tournament } : row),
      });
      const outcome = action === "publish" ? `published to ${destination}` : actionOutcomes[action];
      setNotice(`${tournament.name} ${outcome}.`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to save the tournament change.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppLayout title="Tournament Management" description="Create, edit, and publish tournaments across your authorized facilities.">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/admin/events" className="text-sm font-semibold text-yellow-400 hover:underline">← Back to Event Types</Link>
          <Link href="/admin/events/tournaments/scheduler" className="rounded-lg border border-pbk-gold px-4 py-2 text-sm font-bold text-pbk-gold hover:bg-zinc-800">Tournament Scheduler</Link>
          {dashboard?.canManage && <Link href="/admin/events/tournaments/new" className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-zinc-950 hover:bg-yellow-300">+ Create Tournament</Link>}
        </div>
        {dashboard && (
          <div className="flex flex-wrap gap-4">
            {!!dashboard.facilities.length && (
              <label className="grid max-w-xs gap-2 text-sm font-semibold">
                Host facility
                <select value={facility} onChange={event => setFacility(event.target.value)} className="rounded-lg border border-pbk-line bg-pbk-panel p-2">
                  <option value="">All available facilities</option>
                  {dashboard.facilities.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <label className="grid w-full max-w-xs gap-2 text-sm font-semibold">
              Classification
              <select value={classification} onChange={event => setClassification(event.target.value as TournamentClassification)}
                className="rounded-lg border border-pbk-line bg-pbk-panel p-2">
                {Object.entries(tournamentClassifications).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
        )}
        {notice && <p role="status" className="rounded-xl border border-green-500/40 p-4 text-green-300">{notice}</p>}
        {actionError && <p role="alert" className="rounded-xl border border-red-500/40 p-4 text-red-300">{actionError}</p>}
        {!dashboard && (loadError
          ? <p role="alert" className="rounded-xl border border-red-500/40 p-4 text-red-300">{loadError}</p>
          : <p role="status" className="text-sm text-zinc-300">Loading tournaments…</p>)}
        {dashboard && (
          <>
            {!target && <p className="text-sm text-pbk-muted">This deployment is a preview. Production publishing is unavailable here.</p>}
            {target === "sandbox" && <p className="text-sm text-pbk-muted">Publishing in this sandbox affects only its test listings.</p>}
            <section aria-labelledby="circuit-schedule-heading" className="rounded-xl border border-yellow-600/50 bg-zinc-900/70 p-4">
              <h2 id="circuit-schedule-heading" className="text-sm font-bold text-yellow-300">ZZ2 Circuit tournaments scheduled by year</h2>
              {circuitYears.length ? (
                <dl className="mt-3 flex flex-wrap gap-4">
                  {circuitYears.map(([year, count]) => (
                    <div key={year} className="flex min-w-20 items-baseline gap-3">
                      <dt className="text-sm text-zinc-400">{year}</dt>
                      <dd className="text-lg font-bold text-white">{count}</dd>
                    </div>
                  ))}
                </dl>
              ) : <p className="mt-2 text-sm text-zinc-400">No Circuit tournaments scheduled.</p>}
            </section>
            <section aria-label="Tournament counts" className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
              {sections.map(({ key, label }) => (
                <button key={key} type="button" aria-pressed={group === key} onClick={() => setGroup(group === key ? null : key)}
                  className="rounded-xl border border-zinc-700 bg-zinc-900/70 p-4 text-left hover:border-yellow-400 aria-pressed:border-yellow-400 sm:p-5">
                  <span className="block text-sm text-zinc-400">{label}</span>
                  <span className="mt-2 block text-3xl font-black text-white">{groups[key].length}</span>
                </button>
              ))}
            </section>
            {group && <button type="button" className="text-sm font-semibold text-yellow-400 hover:underline" onClick={() => setGroup(null)}>Show all tournaments</button>}
            {displayedSections.map(section => (
              <section key={section.key} className="rounded-xl border border-zinc-700 bg-zinc-900/70 p-5">
                <h2 className="text-lg font-bold text-white">{section.label}</h2>
                {!groups[section.key].length && <p className="mt-2 text-sm text-zinc-400">{section.empty}</p>}
                <ul className="mt-4 space-y-3">
                  {groups[section.key].map(tournament => {
                    const archived = !!tournament.archived_at;
                    const terminal = tournament.status === "completed" || tournament.status === "cancelled";
                    const active = !archived && !terminal;
                    const canArchiveOrRestore = archived || terminal || tournament.status === "draft";
                    return (
                      <li key={tournament.id} className="rounded-lg border border-zinc-700 bg-zinc-950 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-white">{tournament.name}</h3>
                            {tournament.is_milp && <span className="text-xs font-semibold text-yellow-400">MiLP</span>}
                            {tournament.is_zz2_circuit && <span className="rounded border border-yellow-600/60 px-2 py-0.5 text-xs font-semibold text-yellow-300">ZZ2 Circuit</span>}
                            {tournament.is_moneyball && <span className="rounded border border-yellow-600/60 px-2 py-0.5 text-xs font-bold text-yellow-300">MoneyBall $$$</span>}
                          </div>
                          <span className="text-xs font-semibold uppercase text-zinc-300">{tournament.status} · {tournament.registration_status === "open" ? "Registration Open" : tournamentRegistrationLabels[tournament.registration_status]}</span>
                        </div>
                        <p className="mt-2 text-sm text-zinc-400">{tournament.tournament_facilities?.name ?? "Facility not assigned"} · {tournament.start_date}{tournament.end_date !== tournament.start_date ? " – " + tournament.end_date : ""}</p>
                        {tournament.archived_at && <p className="mt-2 text-sm text-zinc-400">
                          Archived {new Intl.DateTimeFormat("en-US", {
                            dateStyle: "medium", timeZone: tournament.tournament_facilities?.time_zone ?? "America/Los_Angeles",
                          }).format(new Date(tournament.archived_at))}
                        </p>}
                        <div className="mt-3 flex flex-wrap gap-2 text-xs">
                          {tournament.destinations.map(site => (
                            <span key={site.id} className="rounded-md border border-zinc-700 px-2 py-1 text-zinc-300">
                              {site.name} · {site.id === "zz2"
                                ? target === "production"
                                  ? tournament.publish_zz2 && tournament.status === "published" ? "Live" : "Production connected"
                                  : target === "sandbox" ? "Sandbox" : "Production destination"
                                : "Not connected"}
                            </span>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-3">
                          {!archived && <Link href={`/admin/events/tournaments/scheduler?tournament=${tournament.id}`} className={actionStyle}>Schedule</Link>}
                          {dashboard.canManage && !archived && <Link href={`/admin/events/tournaments/${tournament.id}/edit`} className={actionStyle}>Edit</Link>}
                          <Link href={`/admin/events/tournaments/${tournament.id}/preview`} target="_blank" className={actionStyle}>Staff Preview</Link>
                          {dashboard.canManage && target && active && (
                            <button type="button" disabled={!!busyId} className="rounded-lg bg-yellow-400 px-4 py-2 text-sm font-bold text-zinc-950 disabled:opacity-50"
                              onClick={() => changeTournament(tournament, tournament.status === "published" ? "unpublish" : "publish")}>
                              {tournament.status === "published" ? "Unpublish" : `Publish to ${destination}`}
                            </button>
                          )}
                          {active && tournament.status === "published" && tournament.publish_zz2 && target && (
                            <Link href={target === "production" ? `https://zz2pickleball.com/tournaments/${tournament.id}` : `/zz2/tournaments/${tournament.id}`} target="_blank" className={actionStyle}>
                              {target === "production" ? "View on ZZ2" : "View Sandbox Listing"}
                            </Link>
                          )}
                          {dashboard.canManage && active && tournament.status === "published" && tournamentHasEnded(tournament) && (
                            <button type="button" disabled={!!busyId} className={actionStyle} onClick={() => changeTournament(tournament, "complete")}>Mark Completed</button>
                          )}
                          {dashboard.canManage && active && (
                            <>
                              <button type="button" disabled={!!busyId} className={actionStyle} onClick={() => changeTournament(tournament, "cancel")}>Mark Cancelled</button>
                              <button type="button" disabled={!!busyId || tournament.public_registration_seen}
                                aria-describedby={tournament.public_registration_seen ? `delete-protection-${tournament.id}` : undefined}
                                className={`${actionStyle} border-red-500/60 text-red-300 hover:bg-red-950/40`}
                                onClick={() => changeTournament(tournament, "delete")}>Delete Tournament</button>
                            </>
                          )}
                          {dashboard.canManage && canArchiveOrRestore && (
                            <button type="button" disabled={!!busyId} className={actionStyle}
                              onClick={() => changeTournament(tournament, archived ? "restore" : "archive")}>
                              {archived ? "Restore Tournament" : "Archive"}
                            </button>
                          )}
                          {busyId === tournament.id && <span role="status" className="self-center text-sm text-zinc-400">Saving…</span>}
                        </div>
                        {dashboard.canManage && active && tournament.public_registration_seen && (
                          <p id={`delete-protection-${tournament.id}`} className="mt-2 text-sm text-zinc-400">
                            {tournament.status === "draft"
                              ? "Archive this draft to remove it from the list and keep its registration history."
                              : "External registration history may exist. Mark the tournament completed or cancelled to archive it."}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </AppLayout>
  );
}
