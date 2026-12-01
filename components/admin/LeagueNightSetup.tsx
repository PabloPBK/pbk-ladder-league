"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { LeagueSeasonSelector } from "@/components/league-selectors/LeagueSeasonSelector";
import type { LeagueEventRecord } from "@/lib/data/events";
import { leagueDate } from "@/lib/data/league-listings";
import type { LeagueSessionOption } from "@/lib/data/league-session-schedule";

type LeagueNightSetupProps = {
  leagueTitle?: string;
  selectionLocked?: boolean;
  rosterUpload?: ReactNode;
  rosterBusy?: boolean;
  selectedLeagueId: string;
  selectedSeasonId: string;
  eventDate: string;
  sessionNumber: number;
  sessionNote: string;
  isStarting: boolean;
  errorMessage?: string;

  onLeagueChange: (leagueId: string) => void;
  onSeasonChange: (seasonId: string) => void;
  onEventDateChange: (eventDate: string) => void;
  onSessionNumberChange: (
    sessionNumber: number,
  ) => void;
  onSessionNoteChange: (
    sessionNote: string,
  ) => void;
  onStartLeagueNight: () => void;
  sessionNavigation?: {
    isCheckingSession: boolean;
    selectedSession: LeagueSessionOption | null;
    onChooseSession: (session: LeagueSessionOption | null) => void;
    onResumeSession: (session: LeagueEventRecord) => void;
  };
};

export function LeagueNightSetup({
  leagueTitle, selectionLocked, rosterUpload, rosterBusy,
  selectedLeagueId,
  selectedSeasonId,
  eventDate,
  sessionNumber,
  sessionNote,
  isStarting,
  errorMessage,
  onLeagueChange,
  onSeasonChange,
  onEventDateChange,
  onSessionNumberChange,
  onSessionNoteChange,
  onStartLeagueNight,
  sessionNavigation,
}: LeagueNightSetupProps) {
  const [schedule, setSchedule] = useState<{ seasonId: string; sessions: LeagueSessionOption[]; error?: string }>();
  const [manualSeasonId, setManualSeasonId] = useState("");
  const scheduleEnabled = Boolean(sessionNavigation);
  const { isCheckingSession, selectedSession, onChooseSession, onResumeSession } = sessionNavigation ?? {};

  useEffect(() => {
    if (!scheduleEnabled || !selectedSeasonId) return;

    const abort = new AbortController();
    async function loadSchedule() {
      try {
        const response = await fetch(`/api/league-events/schedule?seasonId=${encodeURIComponent(selectedSeasonId)}`, {
          cache: "no-store", signal: abort.signal,
        });
        if (!response.ok) throw new Error("Unable to load the season schedule.");
        const { sessions } = await response.json() as { sessions: LeagueSessionOption[] };
        if (!abort.signal.aborted) setSchedule({ seasonId: selectedSeasonId, sessions });
      } catch {
        if (!abort.signal.aborted) setSchedule({
          seasonId: selectedSeasonId, sessions: [], error: "Unable to load the season dates. You can enter a date manually.",
        });
      }
    }
    void loadSchedule();
    return () => abort.abort();
  }, [scheduleEnabled, selectedSeasonId]);

  const seasonSchedule = scheduleEnabled && schedule?.seasonId === selectedSeasonId ? schedule : undefined;
  const loadingSchedule = Boolean(scheduleEnabled && selectedSeasonId && !seasonSchedule);
  const sessions = seasonSchedule?.sessions ?? [];
  const manual = sessions.length === 0 || manualSeasonId === selectedSeasonId;
  const booked = selectedSession?.event;
  const canStart =
    Boolean(selectedLeagueId) &&
    Boolean(selectedSeasonId) &&
    Boolean(manual || selectedSession) &&
    !booked &&
    !loadingSchedule &&
    Boolean(eventDate) &&
    Number.isInteger(sessionNumber) &&
    sessionNumber >= 1 &&
    !isStarting &&
    !isCheckingSession && !rosterBusy;

  return (
    <section className="mb-8 overflow-hidden rounded-2xl border border-pbk-line bg-pbk-panel">
      <header className="border-b border-pbk-line px-5 py-4">
        <h2 className="mt-1 text-2xl font-bold text-white">
          {selectionLocked ? "Session setup" : "Start a League Night"}
        </h2>

        <p className="mt-1 text-sm text-zinc-400">
          {selectionLocked ? leagueTitle : "Choose the league, season, date, and session before checking players in."}
        </p>
      </header>

      <div className="p-5">
        {!selectionLocked && <LeagueSeasonSelector
          selectedLeagueId={selectedLeagueId}
          selectedSeasonId={selectedSeasonId}
          onLeagueChange={onLeagueChange}
          onSeasonChange={onSeasonChange}
        />}

        {loadingSchedule && <p role="status" className="mt-5 text-sm text-zinc-400">Loading session dates…</p>}
        {seasonSchedule?.error && <p role="alert" className="mt-5 text-sm text-amber-300">{seasonSchedule.error}</p>}

        {sessions.length > 0 && (
          <label className="mt-5 block">
            <span className="mb-2 block text-sm font-semibold text-zinc-300">Session date</span>
            <select
              value={selectedSession?.key ?? (manual ? "manual" : "")}
              onChange={(event) => {
                const value = event.target.value;
                setManualSeasonId(value === "manual" ? selectedSeasonId : "");
                onChooseSession?.(sessions.find(({ key }) => key === value) ?? null);
              }}
              disabled={isStarting || isCheckingSession || rosterBusy}
              className="min-h-12 w-full rounded-xl border border-pbk-line bg-zinc-950 px-4 text-white outline-none focus:border-pbk-blue-light"
            >
              <option value="">Choose a session date</option>
              {sessions.map(({ key, date, number, startTime, endTime, event }) => (
                <option key={key} value={key}>
                  {leagueDate(date)}{startTime ? ` at ${startTime}${endTime ? `–${endTime}` : ""}` : ""} · Session {number}
                  {event?.status === "complete" ? " · Completed" : event ? " · In progress" : " · Scheduled"}
                </option>
              ))}
              <option value="manual">Enter another date or session</option>
            </select>
          </label>
        )}

        {manual && !loadingSchedule && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-zinc-300">
              Event Date
            </span>

            <input
              type="date"
              value={eventDate}
              disabled={isStarting || rosterBusy}
              onChange={(event) =>
                onEventDateChange(
                  event.target.value,
                )
              }
              className="min-h-12 w-full rounded-xl border border-pbk-line bg-zinc-950 px-4 text-white outline-none transition focus:border-pbk-blue-light"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-zinc-300">
              Session Number
            </span>

            <input
              type="number"
              disabled={isStarting || rosterBusy}
              min="1"
              step="1"
              value={sessionNumber}
              onChange={(event) => {
                const value = Number(
                  event.target.value,
                );

                onSessionNumberChange(
                  Number.isInteger(value) &&
                    value >= 1
                    ? value
                    : 1,
                );
              }}
              className="min-h-12 w-full rounded-xl border border-pbk-line bg-zinc-950 px-4 text-white outline-none transition focus:border-pbk-blue-light"
            />
          </label>
        </div>
        )}

        {!booked && !loadingSchedule && (manual || selectedSession) && (
        <>
        {rosterUpload}
        <label className="mt-4 block">
          <span className="mb-2 block text-sm font-semibold text-zinc-300">
            Session Note
            <span className="ml-2 font-normal text-zinc-500">
              Optional
            </span>
          </span>

          <input
            type="text"
            value={sessionNote}
            maxLength={80}
            placeholder="Late session, advanced group, beginners..."
            onChange={(event) =>
              onSessionNoteChange(
                event.target.value,
              )
            }
            className="min-h-12 w-full rounded-xl border border-pbk-line bg-zinc-950 px-4 text-white outline-none transition placeholder:text-zinc-600 focus:border-pbk-blue-light"
          />
        </label>

        <div className="mt-5 rounded-xl border border-pbk-line bg-zinc-950 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Event Preview
          </p>

          <p className="mt-2 font-bold text-white">
            Session {sessionNumber}
            {sessionNote.trim()
              ? ` — ${sessionNote.trim()}`
              : ""}
          </p>

          <p className="mt-1 text-sm text-zinc-400">
            {eventDate ? leagueDate(eventDate) : "Choose an event date"}
          </p>
        </div>
        </>
        )}

        {errorMessage && (
          <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {errorMessage}
          </div>
        )}

        {booked?.status === "complete" ? (
          <Link href={`/history/${booked.id}`} className="mt-5 inline-flex min-h-12 items-center rounded-xl bg-pbk-blue px-6 font-bold text-white hover:bg-pbk-blue-hover">
            View session results
          </Link>
        ) : booked ? (
          <button type="button" disabled={isCheckingSession || rosterBusy} onClick={() => onResumeSession?.(booked)}
            className="mt-5 min-h-12 rounded-xl bg-green-600 px-6 font-bold text-white hover:bg-green-500 disabled:opacity-50">
            {isCheckingSession ? "Opening session…" : "Resume selected session"}
          </button>
        ) : (
        <button
          type="button"
          disabled={!canStart}
          onClick={onStartLeagueNight}
          className="mt-5 min-h-12 w-full rounded-xl bg-pbk-gold px-6 py-3 font-bold text-pbk-ink transition hover:bg-pbk-gold-hover disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400"
        >
          {isStarting
            ? "Starting League Night..."
            : "Start League Night"}
        </button>
        )}
      </div>
    </section>
  );
}
