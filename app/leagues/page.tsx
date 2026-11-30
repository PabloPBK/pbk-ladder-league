"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useFrontDesk } from "@/components/auth/useFrontDesk";
import { AppLayout } from "@/components/layout/AppLayout";
import { rosterWorkspace, type LeagueDirectory } from "@/lib/data/league-directory";

export default function LeaguesPage() {
  const frontDesk = useFrontDesk();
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
    return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {entries.map(({ href, label }) => (
        <div key={href} className="flex flex-col gap-2"><Link href={href} prefetch={false} className="rounded-xl border border-pbk-line bg-pbk-panel p-5 font-bold text-white hover:border-yellow-500 hover:text-yellow-300">
          {label}
        </Link>
        {frontDesk === false && href.startsWith("/admin?") && href.includes("seasonId=") && <button type="button" disabled={closing} onClick={()=>void completeSeason(href,label)} className="self-end text-sm text-zinc-400 underline disabled:opacity-50">Complete Season</button>}
        </div>
      ))}
    </div>;
  }

  return (
    <AppLayout title="Leagues" description="Choose the league and season or event you’re running.">
      <div className="mx-auto max-w-6xl space-y-7">
        {frontDesk === false && (
          <div className="flex flex-wrap gap-4 text-sm text-pbk-blue-light">
            <Link href="/admin/leagues/new">Create League</Link>
            <Link href={rosterWorkspace}>Partnered League Management</Link>
            <Link href="/admin">League setup</Link>
            <Link href="/walking">Score Management</Link>
            <Link href="/tv">Daily Standings</Link>
            <Link href="/display">Season Standings</Link>
            <Link href="/stats">Stats</Link>
            <Link href="/history">History</Link>
          </div>
        )}
        {!directory && !error && <p role="status" className="text-zinc-400">Loading leagues…</p>}
        {error && <div role="alert" className="text-amber-300">
          {error} <button type="button" className="underline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>Try again</button>
          <Link className="ml-3 underline" href="/login?next=/leagues">Sign in</Link>
        </div>}
        {directory && <>
          {directory.current.length ? leagueCards(directory.current) : <p className="text-zinc-400">No current or upcoming leagues.</p>}
          <details className="space-y-3 border-t border-pbk-line pt-4">
            <summary className="cursor-pointer font-semibold text-zinc-300">Past Leagues</summary>
            {directory.past.length ? leagueCards(directory.past) : <p className="text-zinc-400">No past leagues.</p>}
          </details>
        </>}
      </div>
    </AppLayout>
  );
}
