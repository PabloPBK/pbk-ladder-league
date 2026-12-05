"use client";

import { useEffect, useState } from "react";
import { getCurrentRound, type SavedCurrentRound } from "@/lib/data/currentRound";

export function LeagueCourtDisplay({ eventId }: { eventId: string }) {
  const [data, setData] = useState<SavedCurrentRound>();
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let timer: number;
    async function update() {
      try {
        const round = await getCurrentRound(eventId);
        if (!cancelled) {
          setData(round);
          setError("");
        }
      } catch (error) {
        if (!cancelled) setError(error instanceof Error ? error.message : "Unable to load court assignments.");
      } finally {
        if (!cancelled) timer = window.setTimeout(update, 5000);
      }
    }
    void update();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [eventId]);

  const courtCount = data?.courts.length ?? 0;
  const columns = courtCount <= 1 ? 1 : courtCount <= 4 ? 2 : courtCount <= 9 ? 3 : 4;
  const rows = Math.max(1, Math.ceil(courtCount / columns));

  return (
    <main className="flex h-dvh w-full flex-col overflow-hidden bg-zinc-950 p-[1.25vw] text-white">
      {data ? (
        <>
          <header className="mb-[0.8vh] flex shrink-0 flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-b border-zinc-700 pb-[0.65vh]">
            <h1 className="text-[clamp(1.5rem,2.6vw,3.25rem)] font-black leading-tight text-yellow-400">
              Round {data.round.round_number} Court Assignments
            </h1>
            <p className="text-[clamp(0.95rem,1.35vw,1.75rem)] font-semibold text-zinc-300">
              {data.event.name}
            </p>
          </header>
          <div
            className="grid min-h-0 flex-1"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              gap: "clamp(6px, 0.65vw, 14px)",
            }}
          >
            {data.courts.map((court) => (
              <section
                key={court.databaseCourtId}
                className="flex min-h-0 min-w-0 flex-col justify-center overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 px-[0.85vw] py-[0.45vh]"
              >
                <h2 className="shrink-0 border-b border-zinc-700 pb-[0.25vh] text-[clamp(1rem,1.45vw,2rem)] font-extrabold leading-tight text-yellow-300">
                  Court {court.courtNumber}
                </h2>
                <ol className="mt-[0.3vh] flex min-h-0 flex-col justify-center gap-[0.15vh]">
                  {court.players.map((player) => (
                    <li
                      key={player.databasePlayerId}
                      className="break-words text-[clamp(0.82rem,1.2vw,1.65rem)] font-semibold leading-tight"
                    >
                      {player.name}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </>
      ) : (
        <p role={error ? "alert" : "status"} className="m-auto text-center text-2xl text-zinc-300">
          {error || "Loading court assignments…"}
        </p>
      )}
    </main>
  );
}
