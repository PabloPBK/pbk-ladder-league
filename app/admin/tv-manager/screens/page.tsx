"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AppLayout } from "@/components/layout/AppLayout";
import { moneyBallAssignment, moneyBallContent, builtInTvAssignments, circuitTvAssignments, isTvCircuit, savedTvAssignment, tvAssignmentValue, type TvCircuit } from "@/lib/data/tv-assignment";

type TVScreen = {
  id: string;
  name: string;
  location: string | null;
  display_mode: string | null;
  slide_duration: number | null;
  assigned_content: unknown;
  is_active: boolean;
  presentation_id: string | null;
  short_code: string | null;
};

type MoneyBallEvent = {id:string; name:string; event_date:string|null};

type Presentation = {
  id: string;
  name: string;
  is_active: boolean;
};

export default function TVScreensPage() {
  const [screens, setScreens] = useState<TVScreen[]>([]);
  const [presentations, setPresentations] = useState<
    Presentation[]
  >([]);

  const [assignments, setAssignments] = useState<
    Record<string, string>
  >({});

  const [moneyBallEvents, setMoneyBallEvents] = useState<MoneyBallEvent[]>([]);
  const [moneyBallEventsUnavailable, setMoneyBallEventsUnavailable] = useState(false);
  const [moneyBallSelections,setMoneyBallSelections] = useState<Record<string,string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [launchingId, setLaunchingId] = useState<string | null>(
    null
  );
  const [error, setError] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [publishMessage, setPublishMessage] = useState("");

  const [messages, setMessages] = useState<
    Record<string, string>
  >({});

  const loadScreens = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/tv-screens", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to load TV screens"
        );
      }

      const loadedScreens: TVScreen[] = Array.isArray(
        result.screens
      )
        ? result.screens
        : [];

      const loadedPresentations: Presentation[] =
        Array.isArray(result.presentations)
          ? result.presentations
          : [];

      const initialAssignments: Record<string, string> = {};

      for (const screen of loadedScreens) {
        initialAssignments[screen.id] = savedTvAssignment(screen);
      }

      setScreens([...loadedScreens].sort((a, b) => {
        const aNumber = Number(a.name.match(/^TV (\d+)$/)?.[1] ?? Infinity);
        const bNumber = Number(b.name.match(/^TV (\d+)$/)?.[1] ?? Infinity);
        return aNumber - bNumber || a.name.localeCompare(b.name);
      }));
      setPresentations(loadedPresentations);
      setAssignments(initialAssignments);
      setMoneyBallEvents(result.moneyBallEvents ?? []);
      setMoneyBallEventsUnavailable(Boolean(result.moneyBallEventsUnavailable));
      setMoneyBallSelections(Object.fromEntries(loadedScreens.map(s=>[s.id,s.display_mode==="moneyball_live" && typeof s.assigned_content==="string" ? s.assigned_content : ""])));
      setMessages({});
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load TV screens"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadScreens();
  }, [loadScreens]);

  async function saveAssignment(screenId: string) {
    if (savingId !== null) return;

    const selection = assignments[screenId] || "";
    const specialMode = builtInTvAssignments.find(({ mode }) => selection === tvAssignmentValue(mode))?.mode ?? null;
    const selectedId = specialMode ? null : (selection || null);

    setSavingId(screenId);
    setError("");

    setMessages((current) => ({
      ...current,
      [screenId]: "",
    }));

    try {
      const response = await fetch("/api/tv-screens", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          screen_id: screenId,
          presentation_id: selectedId,
          display_mode: specialMode ?? "slideshow",
          moneyball_event_id: specialMode === "moneyball_live" ? moneyBallAssignment(moneyBallSelections[screenId]).eventId : undefined,
          standings_only: moneyBallAssignment(moneyBallSelections[screenId]).standingsOnly,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to save assignment"
        );
      }

      setScreens((current) =>
        current.map((screen) =>
          screen.id === screenId
            ? {
                ...screen,
                presentation_id: selectedId,
                display_mode: specialMode ?? "slideshow",
                assigned_content: result.screen.assigned_content,
              }
            : screen
        )
      );

      setMessages((current) => ({
        ...current,
        [screenId]: "Assignment saved successfully!",
      }));
    } catch (err) {
      setMessages((current) => ({
        ...current,
        [screenId]:
          err instanceof Error
            ? err.message
            : "Unable to save assignment",
      }));
    } finally {
      setSavingId(null);
    }
  }

  async function publishUpdates(screenId: string | null, circuit?: TvCircuit) {
    setPublishing(true);
    setPublishMessage("");
    try {
      const response = await fetch("/api/tv-refresh", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify({screen_id:screenId, circuit}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to publish updates");
      setPublishMessage(circuit
        ? "Tournament schedule refresh requested. Assigned TVs will update automatically. Reload the public display to update it now."
        : `Updates published to ${result.updated} TV(s). Screens will refresh within 5 minutes.`);
    } catch (err) {
      setPublishMessage(err instanceof Error ? err.message : "Publish failed");
    } finally { setPublishing(false); }
  }

  async function launchTV(screenId: string) {
    if (launchingId !== null) return;

    // Open the tab immediately so Safari
    // does not block it as a popup.
    const newTab = window.open("", "_blank");

    if (!newTab) {
      setMessages((current) => ({
        ...current,
        [screenId]:
          "Popup blocked. Please allow popups for this site.",
      }));
      return;
    }

    setLaunchingId(screenId);

    setMessages((current) => ({
      ...current,
      [screenId]: "",
    }));

    try {
      const response = await fetch(
        `/api/tv-screens/${encodeURIComponent(screenId)}/launch`,
        {
          method: "POST",
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to launch TV display"
        );
      }

      if (
        typeof result.url !== "string" ||
        !result.url
      ) {
        throw new Error(
          "The TV launch API did not return a valid URL."
        );
      }

      // Only navigate to a player URL on this site.
      const playerUrl = new URL(result.url, window.location.origin);

      if (
        playerUrl.origin !== window.location.origin ||
        playerUrl.protocol !== window.location.protocol ||
        playerUrl.pathname !==
          `/tv/player/${encodeURIComponent(screenId)}` ||
        !playerUrl.searchParams.get("token")
      ) {
        throw new Error(
          "The TV launch API returned an invalid player URL."
        );
      }

      newTab.location.replace(playerUrl.toString());
    } catch (err) {
      newTab.close();

      setMessages((current) => ({
        ...current,
        [screenId]:
          err instanceof Error
            ? err.message
            : "Unable to launch TV display",
      }));
    } finally {
      setLaunchingId(null);
    }
  }

  return (
    <AppLayout
      title="TV Screens"
      description="Manage your Pickleball Kingdom TV displays."
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <Link
          href="/admin/tv-manager"
          className="text-pbk-gold hover:underline"
        >
          ← Back to TV Display Manager
        </Link>

        <section className="grid gap-3 lg:grid-cols-3" aria-label="Tournament TV displays">
          {Object.entries(circuitTvAssignments).map(([key, display]) => {
            const circuit = isTvCircuit(key) ? key : null;
            return <div key={key} className="space-y-3 rounded-2xl border border-pbk-line bg-pbk-panel p-5">
              <h2 className="text-lg font-bold text-white">{display.label}</h2>
              <Link href={display.path} target="_blank" rel="noopener" className="block text-pbk-gold hover:underline">
                Open public TV display
              </Link>
              {circuit && <button type="button" onClick={() => void publishUpdates(null, circuit)} disabled={publishing}
                className="rounded-lg border border-pbk-gold px-4 py-2 font-bold text-pbk-gold disabled:opacity-50">
                {circuit === "zz2" ? "Refresh ZZ2 Tournaments" : circuit === "milp" ? "Refresh MiLP Tournaments" : "Refresh MoneyBall Events"}
              </button>}
            </div>;
          })}
        </section>

        <section className="rounded-2xl border border-pbk-line bg-pbk-panel p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-white">
                TV Screen Management
              </h2>

              <p className="mt-2 text-sm text-zinc-400">
                TVs are listed in numerical order, with direct display links. Assign presentations to individual TVs.
                Multiple TVs can play the same presentation.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void publishUpdates(null)}
              disabled={publishing}
              className="rounded-lg border border-pbk-gold px-4 py-2 font-bold text-pbk-gold disabled:opacity-50"
            >
              {publishing ? "Publishing..." : "Publish Updates to All TVs"}
            </button>
            <button
              type="button"
              onClick={() => void loadScreens()}
              disabled={
                loading ||
                savingId !== null ||
                launchingId !== null
              }
              className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink disabled:opacity-50"
            >
              {loading ? "Loading..." : "Refresh Screens"}
            </button>
          </div>

          {publishMessage && <p role="status" className="mt-4 text-sm text-pbk-gold">{publishMessage}</p>}

          {loading && (
            <p className="mt-6 text-zinc-400">
              Loading TV screens...
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-red-800 bg-red-950 p-4 text-red-300"
            >
              {error}
            </div>
          )}

          {!loading && !error && screens.length === 0 && (
            <p className="mt-6 text-zinc-400">
              No TV screens registered yet.
            </p>
          )}

          {!loading && !error && screens.length > 0 && (
            <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {screens.map((screen) => {
                const selectedId =
                  assignments[screen.id] ?? "";

                const isMoneyBall = selectedId === tvAssignmentValue("moneyball_live");
                const content = moneyBallSelections[screen.id] ?? "";
                const { eventId: selectedEvent, standingsOnly } = moneyBallAssignment(content);
                const hasChanges = selectedId !== savedTvAssignment(screen) || (isMoneyBall && content !== screen.assigned_content);

                const currentPresentation =
                  presentations.find(
                    (item) =>
                      item.id === screen.presentation_id
                  );

                const isSaving =
                  savingId === screen.id;

                const isLaunching =
                  launchingId === screen.id;

                return (
                  <div
                    key={screen.id}
                    className="rounded-xl border border-pbk-line bg-pbk-sidebar p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-lg font-bold text-white">
                        📺 {screen.name}
                      </h3>

                      <span
                        className={
                          screen.is_active
                            ? "text-sm text-green-400"
                            : "text-sm text-zinc-500"
                        }
                      >
                        {screen.is_active
                          ? "Active"
                          : "Inactive"}
                      </span>
                    </div>

                    <div className="mt-4 space-y-2 text-sm text-zinc-400">
                      <p>
                        Location:{" "}
                        {screen.location || "Not set"}
                      </p>

                      <p>
                        Display Mode:{" "}
                        {screen.display_mode || "Not set"}
                      </p>

                      <p>
                        Slide Duration:{" "}
                        {screen.slide_duration ?? "Not set"}{" "}
                        seconds
                      </p>
                    </div>

                    <div className="mt-5 border-t border-pbk-line pt-5">
                      <label
                        htmlFor={`presentation-${screen.id}`}
                        className="block text-sm font-bold text-white"
                      >
                        Assigned Presentation
                      </label>

                      <select
                        id={`presentation-${screen.id}`}
                        value={selectedId}
                        onChange={(event) => {
                          setAssignments((current) => ({
                            ...current,
                            [screen.id]:
                              event.target.value,
                          }));

                          setMessages((current) => ({
                            ...current,
                            [screen.id]: "",
                          }));
                        }}
                        disabled={savingId !== null}
                        className="mt-3 w-full rounded-lg border border-zinc-600 bg-zinc-800 px-3 py-3 text-sm text-white disabled:opacity-50"
                      >
                        <option value="">
                          No presentation assigned
                        </option>

                        {builtInTvAssignments.map(({ mode, label }) => (
                          <option key={mode} value={tvAssignmentValue(mode)}>{label}</option>
                        ))}

                        {screen.presentation_id &&
                          !currentPresentation && (
                            <option
                              value={
                                screen.presentation_id
                              }
                            >
                              Current presentation
                              (unavailable)
                            </option>
                          )}

                        {presentations.map(
                          (presentation) => (
                            <option
                              key={presentation.id}
                              value={presentation.id}
                            >
                              {presentation.name}
                              {!presentation.is_active
                                ? " (Inactive)"
                                : ""}
                            </option>
                          )
                        )}
                      </select>

                      {isMoneyBall && <div className="mt-3">
                        <label htmlFor={`moneyball-${screen.id}`} className="block text-sm font-bold text-white">Money Ball Event</label>
                        <select id={`moneyball-${screen.id}`} value={selectedEvent} onChange={e=>setMoneyBallSelections(old=>({...old,[screen.id]:e.target.value}))} disabled={savingId!==null} className="mt-2 w-full rounded-lg border border-zinc-600 bg-zinc-800 px-3 py-3 text-sm text-white">
                          <option value="">Choose an event</option>
                          {selectedEvent && !moneyBallEvents.some(e=>e.id===selectedEvent) && <option value={selectedEvent}>Previously assigned event (unavailable)</option>}
                          {moneyBallEvents.map(e=><option key={e.id} value={e.id}>{e.name}{e.event_date ? " · "+e.event_date : ""}</option>)}
                        </select>
                        {selectedEvent && <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-white">
                          <input type="checkbox" className="size-5 accent-yellow-400" checked={standingsOnly} disabled={savingId!==null}
                            onChange={e=>{const value=moneyBallContent(selectedEvent,e.currentTarget.checked);setMoneyBallSelections(old=>({...old,[screen.id]:value}));}} />
                          Standings only
                        </label>}
                        {moneyBallEventsUnavailable && <p className="mt-2 text-xs text-red-400">Unable to load events. Reload this page.</p>}
                      </div>}
                      <button
                        type="button"
                        onClick={() =>
                          void saveAssignment(screen.id)
                        }
                        disabled={
                          savingId !== null ||
                          !hasChanges || (isMoneyBall && !moneyBallEvents.some(e=>e.id===selectedEvent))
                        }
                        className="mt-3 w-full rounded-lg bg-pbk-gold px-4 py-3 text-sm font-bold text-pbk-ink hover:bg-pbk-gold-hover disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isSaving
                          ? "Saving..."
                          : "Save Assignment"}
                      </button>

                      {messages[screen.id] && (
                        <p
                          role="status"
                          className={`mt-3 text-sm ${
                            messages[screen.id] ===
                            "Assignment saved successfully!"
                              ? "text-green-400"
                              : "text-red-400"
                          }`}
                        >
                          {messages[screen.id]}
                        </p>
                      )}

                      <p className="mt-3 text-xs text-zinc-400">
                        Currently assigned:{" "}
                        <span className="text-white">
                          {builtInTvAssignments.find(({ mode }) => mode === screen.display_mode)?.label
                            ?? currentPresentation?.name
                            ?? (screen.presentation_id ? "Unknown presentation" : "None")}
                          {screen.display_mode === "moneyball_live" && (" · " + (moneyBallEvents.find(e=>e.id===screen.assigned_content)?.name ?? "Event unavailable"))}
                        </span>
                      </p>
                    </div>

                    <button type="button" onClick={() => void publishUpdates(screen.id)} disabled={publishing} className="mt-4 w-full rounded-lg bg-pbk-gold px-4 py-3 text-sm font-bold text-pbk-ink disabled:opacity-50">Refresh This TV</button>

                    {screen.short_code && (
                      <a
                        href={`/${encodeURIComponent(screen.short_code)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-5 block w-full rounded-lg border border-pbk-gold px-4 py-3 text-center text-sm font-bold text-pbk-gold transition hover:bg-pbk-gold hover:text-pbk-ink"
                      >
                        Open /{screen.short_code} ↗
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        void launchTV(screen.id)
                      }
                      disabled={
                        launchingId !== null ||
                        !screen.is_active
                      }
                      className="mt-3 block w-full rounded-lg border border-pbk-line px-4 py-3 text-center text-sm font-bold text-zinc-300 transition hover:border-pbk-gold hover:text-pbk-gold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {isLaunching
                        ? "Launching TV..."
                        : "Open TV Display ↗"}
                    </button>

                    <Link
                      href={`/admin/tv-manager/screens/${encodeURIComponent(
                        screen.id
                      )}`}
                      className="mt-4 block border-t border-pbk-line pt-4 text-sm font-semibold text-pbk-gold hover:underline"
                    >
                      Manage TV Settings →
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppLayout>
  );
}
