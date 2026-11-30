"use client";

import { useEffect, useState } from "react";

import {
  getActiveLeagues,
  getSeasonsForLeague,
  createSeason,
  type LeagueRecord,
  type SeasonRecord,
} from "@/lib/data/leagues";

type LeagueSeasonSelectorProps = {
  selectedLeagueId: string;
  selectedSeasonId: string;
  onLeagueChange: (leagueId: string) => void;
  onSeasonChange: (seasonId: string) => void;
};

const emptySeasons: SeasonRecord[] = [];

export function LeagueSeasonSelector({
  selectedLeagueId,
  selectedSeasonId,
  onLeagueChange,
  onSeasonChange,
}: LeagueSeasonSelectorProps) {
  const [leagues, setLeagues] = useState<LeagueRecord[]>([]);
  const [seasonList, setSeasonList] = useState<{ leagueId: string; seasons: SeasonRecord[] }>();
  const [loadingLeagues, setLoadingLeagues] = useState(true);
  const [loadingSeasons, setLoadingSeasons] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [showNewSeason, setShowNewSeason] = useState(false);
  const [newSeasonNumber, setNewSeasonNumber] = useState<number>();
  const [newSeasonStartDate, setNewSeasonStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [isCreatingSeason, setIsCreatingSeason] = useState(false);
  const seasonsLoaded = seasonList?.leagueId === selectedLeagueId;
  const seasons = seasonsLoaded ? seasonList.seasons : emptySeasons;

  useEffect(() => {
    let cancelled = false;

    async function loadLeagues() {
      try {
        setLoadingLeagues(true);
        setErrorMessage("");

        const leagueRecords = await getActiveLeagues();

        if (cancelled) {
          return;
        }

        setLeagues(leagueRecords);
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Unable to load leagues.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingLeagues(false);
        }
      }
    }

    void loadLeagues();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loadingLeagues || leagues.length === 0 || leagues.some(({ id }) => id === selectedLeagueId)) {
      return;
    }

    onLeagueChange(leagues[0].id);
  }, [leagues, loadingLeagues, onLeagueChange, selectedLeagueId]);

  useEffect(() => {
    let cancelled = false;

    async function loadSeasons() {
      if (!selectedLeagueId) return;

      try {
        setLoadingSeasons(true);
        setErrorMessage("");

        const seasonRecords =
          await getSeasonsForLeague(selectedLeagueId);

        if (cancelled) {
          return;
        }

        setSeasonList({ leagueId: selectedLeagueId, seasons: seasonRecords });
      } catch (error) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Unable to load seasons.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingSeasons(false);
        }
      }
    }

    void loadSeasons();

    return () => {
      cancelled = true;
    };
  }, [selectedLeagueId]);

  useEffect(() => {
    if (!seasonsLoaded) {
      return;
    }

    if (seasons.length === 0) {
      if (selectedSeasonId) {
        onSeasonChange("");
      }

      return;
    }

    const selectedSeasonStillExists = seasons.some(
      (season) => season.id === selectedSeasonId,
    );

    if (selectedSeasonStillExists) {
      return;
    }

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(new Date());
    const available = seasons.filter(({ status }) => status === "active" || status === "draft")
      .sort((a, b) => (a.start_date ?? "9999").localeCompare(b.start_date ?? "9999"));
    const activeSeason = available.find(({ status }) => status === "active")
      ?? available.find(({ end_date }) => !end_date || end_date >= today)
      ?? available[0]
      ?? seasons.at(-1)!;

    onSeasonChange(activeSeason.id);
  }, [
    onSeasonChange,
    seasons,
    seasonsLoaded,
    selectedSeasonId,
  ]);


  const numbers = seasons
    .map((season) => Number(season.name.match(/season\s+(\d+)/i)?.[1]))
    .filter((value) => Number.isInteger(value) && value > 0);
  const seasonNumber = newSeasonNumber ?? Math.max(0, ...numbers) + 1;

  async function handleCreateSeason() {
    if (!selectedLeagueId || isCreatingSeason) return;

    try {
      setIsCreatingSeason(true);
      setErrorMessage("");
      const created = await createSeason({
        leagueId: selectedLeagueId,
        seasonNumber,
        startDate: newSeasonStartDate,
      });
      const refreshed = await getSeasonsForLeague(selectedLeagueId);
      setSeasonList({ leagueId: selectedLeagueId, seasons: refreshed });
      onSeasonChange(created.id);
      setShowNewSeason(false);
      setNewSeasonNumber(undefined);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to create season.");
    } finally {
      setIsCreatingSeason(false);
    }
  }

  return (
    <section className="mb-8 rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
      <div className="mb-5">
        <h2 className="text-2xl font-bold text-white">
          League Night
        </h2>

        <p className="mt-1 text-zinc-400">
          Select the league and season for tonight&apos;s event.
        </p>
      </div>

      {errorMessage && (
        <div className="mb-5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-300">
          {errorMessage}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <label className="block">
          <span className="mb-2 block text-sm font-semibold uppercase tracking-wide text-zinc-400">
            League
          </span>

          <select
            value={selectedLeagueId}
            disabled={loadingLeagues}
            onChange={(event) => onLeagueChange(event.target.value)}
            className="min-h-14 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-lg text-white outline-none transition focus:border-blue-500 disabled:cursor-not-allowed disabled:text-zinc-500"
          >
            <option value="">
              {loadingLeagues
                ? "Loading leagues..."
                : "Select a league"}
            </option>

            {leagues.map((league) => (
              <option key={league.id} value={league.id}>
                {league.name}
              </option>
            ))}
          </select>
        </label>

        <div className="block">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">
            <span>Season</span>
            {selectedLeagueId && (
              <button
                type="button"
                onClick={() => setShowNewSeason((value) => !value)}
                className="rounded-lg border border-blue-500/50 px-2.5 py-1 text-xs font-bold normal-case tracking-normal text-blue-300 hover:bg-blue-500/10"
              >
                + New Season
              </button>
            )}
          </div>

          <select
            aria-label="Season"
            value={selectedSeasonId}
            disabled={!selectedLeagueId || loadingSeasons}
            onChange={(event) =>
              onSeasonChange(event.target.value)
            }
            className="min-h-14 w-full rounded-xl border border-zinc-700 bg-zinc-950 px-4 py-3 text-lg text-white outline-none transition focus:border-blue-500 disabled:cursor-not-allowed disabled:text-zinc-500"
          >
            <option value="">
              {loadingSeasons
                ? "Loading seasons..."
                : selectedLeagueId
                  ? "Select a season"
                  : "Select a league first"}
            </option>

            {seasons.map((season) => (
              <option key={season.id} value={season.id}>
                {season.name}
                {season.status === "active" ? " — Active" : season.status === "complete" ? " — Complete" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showNewSeason && selectedLeagueId && (
        <div className="mt-5 rounded-xl border border-blue-500/30 bg-blue-500/10 p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-blue-200">Season Number</span>
              <input
                type="number"
                min="1"
                value={seasonNumber}
                onChange={(event) => setNewSeasonNumber(Math.max(1, Number(event.target.value) || 1))}
                className="min-h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-white"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-blue-200">Start Date</span>
              <input
                type="date"
                value={newSeasonStartDate}
                onChange={(event) => setNewSeasonStartDate(event.target.value)}
                className="min-h-11 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-white"
              />
            </label>
            <button
              type="button"
              disabled={isCreatingSeason}
              onClick={() => void handleCreateSeason()}
              className="min-h-11 self-end rounded-lg bg-blue-600 px-4 font-bold text-white hover:bg-blue-500 disabled:bg-zinc-700"
            >
              {isCreatingSeason ? "Creating..." : `Create Season ${seasonNumber}`}
            </button>
          </div>
          <p className="mt-2 text-xs text-blue-200/80">New seasons are available in League Night. Complete finished seasons from the league directory.</p>
        </div>
      )}

      {selectedLeagueId && selectedSeasonId && (
        <div className="mt-5 rounded-xl border border-green-500/30 bg-green-500/10 p-4 text-green-300">
          League and season selected. Tonight&apos;s event will
          be stored under this season.
        </div>
      )}
    </section>
  );
}
