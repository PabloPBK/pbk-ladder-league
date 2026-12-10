"use client";

import { useState, type FormEvent } from "react";

type Player = { id: string; full_name: string; email: string | null };
type Addition = { playerId: string } | { name: string; email: string };

const inputStyle = "w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-white";
const buttonStyle = "rounded-lg border border-zinc-600 px-3 py-2 text-sm font-semibold hover:bg-zinc-800 disabled:opacity-50";

export function ManualSessionPlayers({ sessionId, attendedIds, disabled, onAdded }: {
  sessionId: string;
  attendedIds: string[];
  disabled: boolean;
  onAdded: () => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Player[] | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const endpoint = `/api/club-rating/sessions/${sessionId}/players/manual`;
  const busy = disabled || searching || adding;

  async function findPlayers(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || search.trim().length < 2) return;
    setSearching(true);
    setResults(null);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${endpoint}?${new URLSearchParams({ search })}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to search for players.");
      setResults(data.players);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to search for players.");
    } finally {
      setSearching(false);
    }
  }

  async function addPlayer(player: Addition) {
    if (busy) return;
    setAdding(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(player),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to add this player.");
      if ("email" in player) {
        setName("");
        setEmail("");
      }
      await onAdded();
      setNotice(`${data.playerName} added as attended.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to add this player.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <details className="mx-6 mb-6 rounded-xl border border-zinc-700 bg-zinc-950/60 p-4">
      <summary className="cursor-pointer font-semibold text-white">Add Players Manually</summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-zinc-400">Players added here are marked attended and appear in PB Vision Score Entry.</p>
        <form onSubmit={findPlayers} className="flex flex-wrap items-end gap-2">
          <label className="grid min-w-52 flex-1 gap-1 text-sm">
            Search existing players by name or email
            <input value={search} onChange={event => { setSearch(event.target.value); setResults(null); }}
              minLength={2} maxLength={200} required disabled={busy} className={inputStyle} />
          </label>
          <button type="submit" disabled={busy} className={buttonStyle}>
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {results?.length === 0 && <p className="text-sm text-zinc-400">No matching players.</p>}
        {!!results?.length && (
          <ul className="divide-y divide-zinc-800">
            {results.map(player => {
              const attended = attendedIds.includes(player.id);
              return (
                <li key={player.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="font-medium">{player.full_name}</p>
                    {player.email && <p className="break-all text-sm text-zinc-400">{player.email}</p>}
                  </div>
                  <button type="button" disabled={busy || attended} className={buttonStyle}
                    aria-label={attended ? undefined : `Add ${player.full_name} as attended`}
                    onClick={() => void addPlayer({ playerId: player.id })}>
                    {attended ? "Already attended" : "Add as Attended"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <details className="border-t border-zinc-800 pt-3">
          <summary className="cursor-pointer text-sm font-semibold">Enter a player by name and email</summary>
          <form onSubmit={event => { event.preventDefault(); void addPlayer({ name, email }); }}
            className="mt-3 flex flex-wrap items-end gap-2">
            <label className="grid min-w-44 flex-1 gap-1 text-sm">
              Full name
              <input value={name} onChange={event => setName(event.target.value)}
                required maxLength={200} disabled={busy} className={inputStyle} />
            </label>
            <label className="grid min-w-44 flex-1 gap-1 text-sm">
              Email
              <input type="email" value={email} onChange={event => setEmail(event.target.value)}
                required maxLength={320} disabled={busy} className={inputStyle} />
            </label>
            <button type="submit" disabled={busy} className={buttonStyle}>Add Player</button>
          </form>
        </details>
        {adding && <p role="status" className="text-sm text-zinc-300">Adding player…</p>}
        {notice && <p role="status" className="text-sm text-green-300">{notice}</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </div>
    </details>
  );
}
