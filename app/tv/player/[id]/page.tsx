"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useParams, useSearchParams } from "next/navigation";
import MoneyBallLiveDisplay from "@/components/tv/MoneyBallLiveDisplay";
import type { MoneyBallTvData } from "@/lib/data/moneyball-tv";
import RoundOneCourtDisplay from "@/components/tv/RoundOneCourtDisplay";
import { circuitTvAssignment, type builtInTvMode } from "@/lib/data/tv-assignment";
import { isLiveRosterSlideType, roundOneSlideType, type RoundOneCourtSlide } from "@/lib/data/tv-roster-slides";

type TeamEntry = {
  id: string;
  rank: number;
  player1: string;
  player2: string;
  player1_rating: number | null;
  player2_rating: number | null;
  combined_rating: number | null;
};

type FreeAgentEntry = {
  id: string;
  rank: number;
  name: string;
  rating: number | null;
};

type RosterData = {
  event_name: string;
  rating_method: string | null;
  entries: TeamEntry[] | FreeAgentEntry[];
};

type Slide = {
  id: string;
  title: string | null;
  media_type: string;
  media_url: string | null;
  sort_order: number;
  duration_seconds: number | null;
  roster?: RosterData;
  assignments?: RoundOneCourtSlide | null;
};

type PlayerData = {
  leagueSession?: { eventId: string; mode: "courts" | "standings" };
  moneyBallRoom?: MoneyBallTvData | null;
  embeddedDisplay?: { path: string; label: string };
  screen: {
    id: string;
    name: string;
    revision?: string | null;
    display_mode?: "single" | "slideshow" | ReturnType<typeof builtInTvMode>;
    slide_duration?: number | null;
  };
  presentation: {
    id: string;
    name: string;
    logo_url: string | null;
  } | null;
  slides: Slide[];
};

const ROSTER_PAGE_SIZE = 8;

function getDuration(value: number | null | undefined) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    return 10;
  }

  return Math.max(1, Math.min(value, 3600));
}

function formatRating(value: number | null | undefined) {
  return typeof value === "number" &&
    Number.isFinite(value)
    ? value.toFixed(2)
    : "NR";
}

function ratingLabel(method: string | null | undefined) {
  switch (method) {
    case "dupr_singles":
      return "DUPR Singles";
    case "club_rating":
      return "Club Rating";
    default:
      return "DUPR Doubles";
  }
}

function rosterPageCount(slide: Slide | null | undefined) {
  if (
    !slide ||
    (slide.media_type !== "roster_teams" &&
      slide.media_type !== "roster_free_agents")
  ) {
    return 1;
  }

  return Math.max(
    1,
    Math.ceil(
      (slide.roster?.entries?.length ?? 0) / ROSTER_PAGE_SIZE
    )
  );
}

function LiveRosterDisplay({
  slide,
  pageIndex,
  logoUrl,
}: {
  slide: Slide;
  pageIndex: number;
  logoUrl?: string | null;
}) {

  const roster = slide.roster;
  const isTeams = slide.media_type === "roster_teams";
  const allEntries = roster?.entries ?? [];

  const totalPages = rosterPageCount(slide);
  const safePageIndex = Math.min(
    Math.max(0, pageIndex),
    totalPages - 1
  );

  const entries = allEntries.slice(
    safePageIndex * ROSTER_PAGE_SIZE,
    (safePageIndex + 1) * ROSTER_PAGE_SIZE
  );

  const useTwoColumns = entries.length > 6;
  const midpoint = Math.ceil(entries.length / 2);

  const columns = useTwoColumns
    ? [
        entries.slice(0, midpoint),
        entries.slice(midpoint),
      ]
    : [entries];

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-black px-[2.5vw] py-[2.5vh] text-white">
      <header className="shrink-0 border-b-2 border-yellow-400 pb-[2vh]">
        <div className="flex items-center justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[clamp(14px,1.4vw,26px)] font-black uppercase tracking-[0.2em] text-yellow-400">
              Pickleball Kingdom
            </p>

            <h1 className="mt-2 truncate text-[clamp(28px,3.2vw,62px)] font-black uppercase leading-tight">
              {roster?.event_name ?? "Live Event"}
            </h1>

            <p className="mt-2 text-[clamp(16px,1.6vw,30px)] font-bold uppercase text-zinc-300">
              {isTeams
                ? "Live Team Rankings"
                : "Live Free Agents"}
            </p>
          </div>
  
<div className="flex shrink-0 items-center gap-[2vw]">
  <div className="rounded-xl border border-yellow-400 px-[2vw] py-[1vh] text-right">
    <p className="text-[clamp(12px,1vw,20px)] uppercase tracking-wider text-zinc-400">
      Rating Method
    </p>

    <p className="mt-1 text-[clamp(17px,1.7vw,32px)] font-black text-yellow-400">
      {ratingLabel(roster?.rating_method)}
    </p>
  </div>

  {logoUrl && (
    <div className="flex h-[clamp(80px,12vh,160px)] w-[clamp(80px,12vw,180px)] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-black">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoUrl}
        alt="Presentation logo"
        className="max-h-full max-w-full object-contain"
      />
    </div>
  )}
</div>

        </div>
      </header>

      {entries.length === 0 ? (
        <div className="flex flex-1 items-center justify-center text-center">
          <div>
            <p className="text-[clamp(24px,2.8vw,52px)] font-black text-yellow-400">
              {isTeams
                ? "No Teams Assigned Yet"
                : "No Free Agents"}
            </p>

            <p className="mt-4 text-[clamp(16px,1.4vw,26px)] text-zinc-400">
              This display updates automatically.
            </p>
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-hidden pt-[2vh]">
          <div
            className="grid h-full gap-[1.5vw]"
            style={{
              gridTemplateColumns: useTwoColumns
                ? "repeat(2, minmax(0, 1fr))"
                : "minmax(0, 1fr)",
            }}
          >
            {columns.map((column, columnIndex) => (
              <div
                key={columnIndex}
                className="grid min-h-0 min-w-0 gap-[1.2vh]"
                style={{ gridTemplateRows: `repeat(${column.length}, minmax(0, 1fr))` }}
              >
                {column.map((entry) => {
                  if (isTeams) {
                    const team = entry as TeamEntry;

                    return (
                      <div
                        key={team.id}
                        className="flex h-full min-h-0 min-w-0 items-center gap-[1.2vw] rounded-xl border border-zinc-800 bg-zinc-900 px-[1.2vw]"
                      >
                        <div className="flex h-[clamp(42px,4.5vw,70px)] w-[clamp(42px,4.5vw,70px)] shrink-0 items-center justify-center rounded-lg bg-yellow-400 text-[clamp(20px,2vw,38px)] font-black text-black">
                          {team.rank}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-3">
                            <p className="min-w-0 flex-1 truncate text-[clamp(17px,1.7vw,32px)] font-bold leading-tight">
                              {team.player1}
                            </p>

                            <span className="shrink-0 text-[clamp(11px,0.9vw,18px)] text-zinc-400">
                              {formatRating(
                                team.player1_rating
                              )}
                            </span>
                          </div>

                          <div className="mt-1 flex min-w-0 items-center gap-3">
                            <p className="min-w-0 flex-1 truncate text-[clamp(15px,1.5vw,29px)] font-bold leading-tight">
                              {team.player2}
                            </p>

                            <span className="shrink-0 text-[clamp(11px,0.9vw,18px)] text-zinc-400">
                              {formatRating(
                                team.player2_rating
                              )}
                            </span>
                          </div>
                        </div>

                        <div className="shrink-0 border-l border-zinc-700 pl-[1vw] text-right">
                          <p className="text-[clamp(24px,2.4vw,46px)] font-black leading-tight text-yellow-400">
                            {formatRating(
                              team.combined_rating
                            )}
                          </p>

                          <p className="mt-1 text-[clamp(10px,0.8vw,16px)] text-zinc-400">
                            Combined
                          </p>
                        </div>
                      </div>
                    );
                  }

                  const agent = entry as FreeAgentEntry;

                  return (
                    <div
                      key={agent.id}
                      className="flex h-full min-h-0 min-w-0 items-center gap-[1.2vw] rounded-xl border border-zinc-800 bg-zinc-900 px-[1.2vw]"
                    >
                      <div className="flex h-[clamp(40px,4vw,65px)] w-[clamp(40px,4vw,65px)] shrink-0 items-center justify-center rounded-lg bg-yellow-400 text-[clamp(19px,1.9vw,36px)] font-black text-black">
                        {agent.rank}
                      </div>

                      <p className="min-w-0 flex-1 truncate text-[clamp(17px,1.7vw,32px)] font-bold">
                        {agent.name}
                      </p>

                      <p className="shrink-0 text-[clamp(21px,2.2vw,42px)] font-black text-yellow-400">
                        {formatRating(agent.rating)}
                      </p>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      <footer className="mt-[1vh] flex shrink-0 items-center justify-between border-t border-zinc-800 pt-[1.5vh] text-[clamp(12px,1vw,20px)] text-zinc-400">
        <span>
          {allEntries.length}{" "}
          {isTeams
            ? allEntries.length === 1
              ? "Team"
              : "Teams"
            : allEntries.length === 1
              ? "Free Agent"
              : "Free Agents"}
        </span>

        <span className="font-bold text-yellow-400">
          {totalPages > 1
            ? `PAGE ${safePageIndex + 1} OF ${totalPages} • `
            : ""}
          LIVE • AUTO UPDATING
        </span>
      </footer>
    </div>
  );
}
export default function TVPlayerPage({
  publicShortCode,
}: {
  publicShortCode?: string;
} = {}) {
  
const params = useParams<{ id: string }>();
const searchParams = useSearchParams();

const screenId = params.id;
const token = searchParams.get("token") ?? "";
const isPublicDisplay = Boolean(publicShortCode);

  const [player, setPlayer] = useState<PlayerData | null>(
    null
  );
  const [currentIndex, setCurrentIndex] = useState(0);
  const [rosterPageIndex, setRosterPageIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const playerRef = useRef<PlayerData | null>(null);
  const indexRef = useRef(0);
  const rosterPageRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  const slides = player?.slides ?? [];
  const currentSlide = slides[currentIndex] ?? null;

  const displayMode =
    player?.screen.display_mode ?? "slideshow";

  const isSlideshow =
    displayMode === "slideshow" && slides.length > 1;

  const circuitDisplay = player?.embeddedDisplay ?? circuitTvAssignment(displayMode);
  const isDailySchedule = displayMode === "daily_schedule";
  const isSeasonStandings = displayMode === "dupr_season";
  const isDailyStandings = displayMode === "dupr_daily";

  const advanceSlide = useCallback(() => {
    const data = playerRef.current;

    if (!data) return;

    const activeSlide = data.slides[indexRef.current];
    const pages = rosterPageCount(activeSlide);

    // Display every roster page before changing slides.
    if (rosterPageRef.current + 1 < pages) {
      const nextPage = rosterPageRef.current + 1;

      rosterPageRef.current = nextPage;
      setRosterPageIndex(nextPage);
      return;
    }

    const canAdvanceSlide =
      (data.screen.display_mode ?? "slideshow") ===
        "slideshow" && data.slides.length > 1;

    if (!canAdvanceSlide) {
      // In single-screen mode, cycle roster pages.
      if (pages > 1) {
        rosterPageRef.current = 0;
        setRosterPageIndex(0);
      }

      return;
    }

    const next =
      (indexRef.current + 1) % data.slides.length;

    indexRef.current = next;
    rosterPageRef.current = 0;

    setRosterPageIndex(0);
    setCurrentIndex(next);
  }, []);

  // Static displays refresh every 23 hours (before 24-hour signed media URLs expire).
  // Live roster displays refresh every 2 minutes. Slide rotation is entirely local.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;
    let lastRevision: string | null = null;

    playerRef.current = null;
    indexRef.current = 0;
    rosterPageRef.current = 0;

    setPlayer(null);
    setCurrentIndex(0);
    setRosterPageIndex(0);
    setLoading(true);
    setError("");

   if (!token && !isPublicDisplay) {
      setError(
        "This TV does not have a display access token."
      );
      setLoading(false);
      return;
    }

    async function loadPlayer() {
      if (inFlight || cancelled) return;

      inFlight = true;

      try {
        const query = publicShortCode
  ? new URLSearchParams({
      short_code: publicShortCode,
    })
  : new URLSearchParams({
      screen_id: screenId,
      token,
    });

        query.set("embedded_display", "1");
        const response = await fetch(
          `/api/tv-player?${query.toString()}`,
          { cache: "no-store" }
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error ||
              "Unable to load TV presentation"
          );
        }

        if (cancelled) return;

        const nextPlayer = result as PlayerData;
        const previousPlayer = playerRef.current;

        const previousSignature = JSON.stringify({
          presentation:
            previousPlayer?.presentation?.id ?? null,
          mode:
            previousPlayer?.screen.display_mode ?? null,
          duration:
            previousPlayer?.screen.slide_duration ?? null,
          slides: (previousPlayer?.slides ?? []).map(
            (slide) => ({
              id: slide.id,
              type: slide.media_type,
              duration: slide.duration_seconds,
            })
          ),
        });

        const nextSignature = JSON.stringify({
          presentation:
            nextPlayer.presentation?.id ?? null,
          mode:
            nextPlayer.screen.display_mode ?? null,
          duration:
            nextPlayer.screen.slide_duration ?? null,
          slides: (nextPlayer.slides ?? []).map(
            (slide) => ({
              id: slide.id,
              type: slide.media_type,
              duration: slide.duration_seconds,
            })
          ),
        });

        if (
          previousSignature !== nextSignature ||
          indexRef.current >= nextPlayer.slides.length
        ) {
          indexRef.current = 0;
          rosterPageRef.current = 0;

          setCurrentIndex(0);
          setRosterPageIndex(0);
        } else {
          // Keep the current page during data refreshes.
          // Clamp the page if the roster has become smaller.
          const active =
            nextPlayer.slides[indexRef.current];

          const maxPage = rosterPageCount(active) - 1;

          if (rosterPageRef.current > maxPage) {
            rosterPageRef.current = maxPage;
            setRosterPageIndex(maxPage);
          }
        }

        playerRef.current = nextPlayer;
        lastRevision = nextPlayer.screen.revision ?? lastRevision;
        setPlayer(nextPlayer);
        setError("");
      } catch (err) {
        if (cancelled) return;

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load TV presentation"
        );
      } finally {
        inFlight = false;

        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadPlayer();

    const interval = window.setInterval(() => {
      const current = playerRef.current;
      const hasLiveRoster = current?.slides.some(
        (slide) => isLiveRosterSlideType(slide.media_type)
      );
      // Retry failed initial loads; otherwise skip routine static queries.
      if (!current || hasLiveRoster) void loadPlayer();
    }, 120000);

    const moneyBallRefresh = window.setInterval(() => {
      if(playerRef.current?.screen.display_mode === "moneyball_live" && !playerRef.current.leagueSession) void loadPlayer();
    }, 15000);

    // Check a single timestamp instead of reloading slides and media.
    const revisionCheck = window.setInterval(async () => {
      if (cancelled || inFlight) return;
      const current = playerRef.current;
      if (!current || (current.screen.display_mode==="moneyball_live" && !current.leagueSession)) return;
      try {
        const query = publicShortCode
          ? new URLSearchParams({short_code: publicShortCode})
          : new URLSearchParams({screen_id: screenId, token});
        const response = await fetch(`/api/tv-refresh?${query.toString()}`, {cache:"no-store"});
        if (!response.ok) return;
        const result = await response.json();
        if (lastRevision !== result.revision) {
          await loadPlayer();
        }
      } catch { /* Daily fallback still refreshes the presentation. */ }
    }, 30 * 1000);

    const dailyRefresh = window.setInterval(() => {
      void loadPlayer();
    }, 23 * 60 * 60 * 1000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearInterval(dailyRefresh);
      window.clearInterval(revisionCheck);
      window.clearInterval(moneyBallRefresh);
    };
}, [screenId, token, publicShortCode, isPublicDisplay]);
  // Advance images and roster pages using saved durations.
  useEffect(() => {
    if (!currentSlide) return;

    const hasMultipleRosterPages =
      rosterPageCount(currentSlide) > 1;

    if (!isSlideshow && !hasMultipleRosterPages) {
      return;
    }

    if (currentSlide.media_type.startsWith("video")) {
      return;
    }

    const duration = getDuration(
      currentSlide.duration_seconds ??
        player?.screen.slide_duration
    );

    const timer = window.setTimeout(() => {
      advanceSlide();
    }, duration * 1000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    currentSlide?.id,
    currentSlide?.media_type,
    currentSlide?.duration_seconds,
    currentSlide?.roster?.entries.length,
    rosterPageIndex,
    player?.screen.slide_duration,
    isSlideshow,
    advanceSlide,
  ]);

  // Preserve automatic video playback.
  useEffect(() => {
    if (
      !currentSlide ||
      !currentSlide.media_type.startsWith("video")
    ) {
      return;
    }

    const video = videoRef.current;

    if (!video) return;

    video.currentTime = 0;

    void video.play().catch(() => {
      // Muted autoplay is supported by most TV browsers.
    });
  }, [currentSlide?.id, currentSlide?.media_type]);

  return (
    <main className="pbk-operations fixed inset-0 overflow-hidden bg-black text-white">
      {player?.leagueSession ? (
        <iframe
          src={`/tv/session/${encodeURIComponent(player.leagueSession.eventId)}?view=${player.leagueSession.mode}`}
          title={player.leagueSession.mode === "courts" ? "Court Assignments" : "Session Live Standings"}
          className="h-full w-full border-0"
        />
      ) : player && displayMode === "moneyball_live" ? (
        <MoneyBallLiveDisplay key={player.moneyBallRoom?.eventId ?? "waiting"} data={player.moneyBallRoom ?? null} stale={Boolean(error)} />
      ) : player && circuitDisplay ? (
        <iframe
          key={player.screen.revision}
          src={circuitDisplay.path}
          title={circuitDisplay.label}
          className="h-full w-full border-0"
        />
      ) : player && (isSeasonStandings || isDailyStandings) ? (
        <iframe
          src={isSeasonStandings ? "/display" : "/tv"}
          title={isSeasonStandings ? "DUPR Season Standings" : "Daily DUPR Standings"}
          className="h-full w-full border-0"
        />
      ) : player && isDailySchedule ? (
        <iframe
          src="/schedule"
          title="Daily Operations Schedule"
          className="h-full w-full border-0"
        />
      ) : (
        <>
      {loading && !player && (
        <div className="flex h-full items-center justify-center">
          <div className="text-center">
            <p className="text-3xl font-bold text-yellow-400">
              Pickleball Kingdom
            </p>

            <p className="mt-4 text-lg text-zinc-400">
              Loading TV presentation...
            </p>
          </div>
        </div>
      )}

      {!loading && error && !player && (
        <div className="flex h-full items-center justify-center p-8">
          <div className="max-w-xl text-center">
            <p className="text-3xl font-bold text-yellow-400">
              TV Display Unavailable
            </p>

            <p className="mt-4 text-lg text-zinc-400">
              {error}
            </p>

            {token && (
              <p className="mt-3 text-sm text-zinc-500">
                This screen will automatically try again.
              </p>
            )}
          </div>
        </div>
      )}

      {player && !player.presentation && (
        <div className="flex h-full items-center justify-center p-8">
          <div className="text-center">
            <p className="text-4xl font-black text-yellow-400">
              Pickleball Kingdom
            </p>

            <p className="mt-5 text-xl text-zinc-300">
              {player.screen.name}
            </p>

            <p className="mt-3 text-zinc-500">
              Waiting for a presentation assignment...
            </p>
          </div>
        </div>
      )}

      {player &&
        player.presentation &&
        slides.length === 0 && (
          <div className="flex h-full items-center justify-center p-8">
            <div className="text-center">
              <p className="text-4xl font-black text-yellow-400">
                Pickleball Kingdom
              </p>

              <p className="mt-5 text-xl text-zinc-300">
                {player.presentation.name}
              </p>

              <p className="mt-3 text-zinc-500">
                No slides have been added yet.
              </p>
            </div>
          </div>
        )}

      {currentSlide &&
        currentSlide.media_type === roundOneSlideType && (
          <RoundOneCourtDisplay
            assignments={currentSlide.assignments}
            logoUrl={player?.presentation?.logo_url}
          />
        )}

      {currentSlide &&
        (currentSlide.media_type === "roster_teams" ||
          currentSlide.media_type ===
            "roster_free_agents") && (     
<LiveRosterDisplay
  slide={currentSlide}
  pageIndex={rosterPageIndex}
  logoUrl={player?.presentation?.logo_url}
/>
        )}

      {currentSlide &&
        currentSlide.media_type.startsWith("image") &&
        currentSlide.media_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={currentSlide.id}
            src={currentSlide.media_url}
            alt={
              currentSlide.title || "TV presentation"
            }
            className="h-full w-full object-contain"
            onError={advanceSlide}
          />
        )}

      {currentSlide &&
        currentSlide.media_type.startsWith("video") &&
        currentSlide.media_url && (
          <video
            key={currentSlide.id}
            ref={videoRef}
            src={currentSlide.media_url}
            autoPlay
            muted
            playsInline
            preload="auto"
            loop={!isSlideshow}
            onEnded={
              isSlideshow ? advanceSlide : undefined
            }
            onError={
              isSlideshow ? advanceSlide : undefined
            }
            className="h-full w-full object-contain"
          />
        )}

      {currentSlide &&
        !currentSlide.media_type.startsWith("image") &&
        !currentSlide.media_type.startsWith("video") &&
        !isLiveRosterSlideType(currentSlide.media_type) && (
          <div className="flex h-full items-center justify-center">
            <p className="text-zinc-400">
              Unsupported slide format
            </p>
          </div>
        )}

      {error && player && (
        <div className="absolute bottom-4 right-4 rounded-lg bg-black/70 px-3 py-2 text-xs text-zinc-400">
          Connection interrupted. Retrying...
        </div>
      )}
        </>
      )}
    </main>
  );
}
