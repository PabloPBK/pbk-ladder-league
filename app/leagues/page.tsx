"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useOperationsStaffSession } from "@/components/auth/useOperationsStaffSession";
import { canShowOperationsShortcut } from "@/lib/data/operations-navigation";
import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { AppLayout } from "@/components/layout/AppLayout";
import { ProgramCard, ProgramCardGrid, ProgramOverview } from "@/components/layout/ProgramDashboard";
import { rosterWorkspace, type LeagueDirectory } from "@/lib/data/league-directory";

const leagueTools = [
  { href: "/admin/leagues/new", title: "Create League", description: "Set up a league and its season schedule." },
  { href: rosterWorkspace, title: "Partnered League Management", description: "Manage partnered league events, players, and teams." },
  { href: "/admin", title: "League setup", description: "Open session backups and start or resume League Night." },
  { href: "/walking", title: "Score Management", description: "Record and review League Night scores." },
  { href: "/tv", title: "Daily Standings", description: "Open today’s league standings display." },
  { href: "/display", title: "Season Standings", description: "Open the season standings display." },
  { href: "/stats", title: "Stats", description: "Review player and league statistics." },
  { href: "/history", title: "History", description: "Browse previous League Night results." },
];

export default function LeaguesPage() {
  const frontDesk = useFrontDesk();
  const session = useOperationsStaffSession();
  const visibleTools = leagueTools.filter(({ href }) => canShowOperationsShortcut(session, href));
  const [directory, setDirectory] = useState<LeagueDirectory>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/league-directory", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 401 ? "Sign in to open the league directory." : "Unable to load leagues.");
        const result = await response.json() as LeagueDirectory;
        if (!controller.signal.aborted) setDirectory(result);
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load leagues.");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const [closing, setClosing] = useState(false);
  async function completeSeason(href: string, label: string) {
    const seasonId = new URL(href, window.location.origin).searchParams.get("seasonId");
    if (!seasonId || !window.confirm("Complete " + label + "? It will move to Past Leagues. All results will be preserved.")) return;
    setClosing(true); setError("");
    try {
      const response = await fetch("/api/seasons", {method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({seasonId})});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to complete season.");
      setAttempt(a=>a+1);
    } catch(e) { setError(e instanceof Error ? e.message : "Unable to complete season."); }
    finally {setClosing(false);}
  }

  function leagueCards(entries: LeagueDirectory["current"]) {
    return (
      <ProgramCardGrid>
        {entries.map(({ href, label }) => (
          <div key={href} className="grid grid-rows-[1fr_auto] gap-2">
            <ProgramCard href={href} prefetch={false} title={label} action="Open league" />
            {frontDesk === false && canShowOperationsShortcut(session, "/api/seasons", "PATCH") && href.startsWith("/admin?") && href.includes("seasonId=") && (
              <button type="button" disabled={closing} onClick={() => void completeSeason(href, label)}
                className="justify-self-end text-sm text-zinc-400 underline disabled:opacity-50">
                Complete Season
              </button>
            )}
          </div>
        ))}
      </ProgramCardGrid>
    );
  }

  return (
    <AppLayout title="Leagues" backLink={{ href: "/", label: "Operations Hub" }} description="Choose the league and season or event you’re running.">
      <div className="mx-auto max-w-6xl space-y-8">
        <ProgramOverview title="League Dashboard">
          Open a current league for League Night, or find completed seasons in Past Leagues.
        </ProgramOverview>
        {!directory && !error && <p role="status" className="text-zinc-400">Loading leagues…</p>}
        {error && <div role="alert" className="text-amber-300">
          {error} <button type="button" className="underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button>
          <Link className="ml-3 underline" href="/login?next=/leagues">Sign in</Link>
        </div>}
        {directory && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-white">Current and upcoming leagues</h2>
            {directory.current.length ? leagueCards(directory.current) : <p className="text-zinc-400">No current or upcoming leagues.</p>}
            <details className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <summary className="cursor-pointer font-semibold text-white">Past Leagues</summary>
              {directory.past.length ? leagueCards(directory.past) : <p className="text-zinc-400">No past leagues.</p>}
            </details>
          </section>
        )}
        {frontDesk === false && visibleTools.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-xl font-bold text-white">League tools</h2>
            <ProgramCardGrid>
              {visibleTools.map((tool) => <ProgramCard key={tool.href} {...tool} />)}
            </ProgramCardGrid>
          </section>
        )}
      </div>
    </AppLayout>
  );
}
