
"use client";

import { OperationsShell } from "@/components/layout/OperationsShell";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";

type Player = {
  id: string;
  full_name: string;
  attendance_status: string;
};

type RosterPlayer = {
  id: string;
  club_rating_player_id: string;
  attendance_status: string;
  club_rating_players: {
    id: string;
    full_name: string;
  } | null;
};
type Session = {
  id: string;
  session_name: string | null;
  session_date: string;
  status: string;
  players_per_game: 1 | 4;
};

type RecordedVideo = {
  videoId: string;
  gameNumber: number;
  scores: { playerId: string; rating: number }[];
};

type Score = {
  playerId: string;
  rating: string;
};

function emptyScores(count: 1 | 4 = 4, ratedPlayerId = ""): Score[] {
  return Array.from({ length: count }, () => ({
    playerId: count === 1 ? ratedPlayerId : "",
    rating: "",
  }));
}

function newVideoId() {
  return crypto.randomUUID();
}

const inputClass =
  "w-full rounded-lg border border-gray-600 bg-gray-950 " +
  "px-4 py-3 text-white placeholder:text-gray-500 " +
  "focus:border-blue-500 focus:outline-none " +
  "focus:ring-2 focus:ring-blue-500/30";

const labelClass =
  "mb-2 block text-sm font-medium text-gray-200";

export default function PBVisionScoresPage() {
  const params = useParams();
  const sessionId = params.id as string;

  const [session, setSession] =
    useState<Session | null>(null);

  const [players, setPlayers] =
    useState<Player[]>([]);

  const [scores, setScores] =
    useState<Score[]>(emptyScores);

  const [videoId, setVideoId] = useState("");
  const [videos, setVideos] = useState<RecordedVideo[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [editingVideo, setEditingVideo] = useState<string | null>(null);
  const [editScores, setEditScores] = useState<Score[]>([]);
  const [reason, setReason] = useState("");
  const [deletingVideo, setDeletingVideo] = useState<RecordedVideo | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const missedGame = session?.status === "completed";
  const playersPerGame = session?.players_per_game ?? 4;
  const individual = playersPerGame === 1;

  const loadVideos = useCallback((signal?: AbortSignal) =>
    fetch(`/api/club-rating/sessions/${sessionId}/videos`, { cache: "no-store", signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || "Unable to load recorded videos.");
        }
        if (!signal?.aborted) setVideos(data.videos ?? []);
      })
      .catch((err: unknown) => {
        if (!signal?.aborted) {
          setError(err instanceof Error ? err.message : "Unable to load videos.");
        }
      })
      .finally(() => {
        if (!signal?.aborted) setVideosLoading(false);
      }), [sessionId]);

  function beginEdit(video: RecordedVideo) {
    setDeletingVideo(null);
    setEditingVideo(video.videoId);
    setEditScores(video.scores.map((score) => ({
      playerId: score.playerId,
      rating: String(score.rating),
    })));
    setReason("");
    setError("");
    setSuccess("");
  }

  async function saveCorrection() {
    if (!editingVideo || correcting) return;
    if (reason.trim().length < 10 || reason.trim().length > 500) {
      setError("Correction reason must be 10 to 500 characters.");
      return;
    }
    if (editScores.some((score) =>
      score.rating.trim() === "" ||
      !Number.isFinite(Number(score.rating)) ||
      Number(score.rating) < 0 || Number(score.rating) > 8
    )) {
      setError("Enter a valid rating between 0 and 8 for every player.");
      return;
    }
    setCorrecting(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/club-rating/videos/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          videoId: editingVideo,
          reason: reason.trim(),
          scores: editScores.map((score) => ({
            playerId: score.playerId,
            rating: Number(score.rating),
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Unable to correct video.");
      }
      setEditingVideo(null);
      setReason("");
      setSuccess(`${data.result?.scoresChanged ?? 0} score(s) corrected successfully.`);
      setVideosLoading(true);
      await loadVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to correct video.");
    } finally {
      setCorrecting(false);
    }
  }

  async function deleteGame() {
    if (!deletingVideo || correcting || saving) return;
    if (deleteReason.trim().length < 10 || deleteReason.trim().length > 500) {
      setError("Enter a deletion reason of 10 to 500 characters.");
      return;
    }
    setCorrecting(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/club-rating/videos/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, videoId: deletingVideo.videoId, reason: deleteReason.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to remove the game.");
      setSuccess(`Game ${deletingVideo.gameNumber} removed from this session.`);
      setDeletingVideo(null);
      setDeleteReason("");
      setVideosLoading(true);
      await loadVideos();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to remove the game.");
    } finally {
      setCorrecting(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();

    async function loadRoster() {
      try {
        const response = await fetch(
          `/api/club-rating/sessions/${sessionId}/players`,
          { cache: "no-store", signal: controller.signal }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Unable to load session."
          );
        }

        if (controller.signal.aborted) return;
        setSession(data.session);
        setVideoId(newVideoId());

        const rosterPlayers = (data.players || []) as RosterPlayer[];
        const attendedPlayers = rosterPlayers.flatMap((player) =>
          player.attendance_status === "attended" && player.club_rating_players
            ? [{
                id: player.club_rating_player_id,
                full_name: player.club_rating_players.full_name,
                attendance_status: player.attendance_status,
              }]
            : []
        );
        setPlayers(attendedPlayers);
        setScores(emptyScores(data.session.players_per_game, attendedPlayers[0]?.id));
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load players."
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    if (sessionId) {
      loadRoster();
      void loadVideos(controller.signal);
    }
    return () => controller.abort();
  }, [sessionId, loadVideos]);

  function updateScore(
    index: number,
    field: keyof Score,
    value: string
  ) {
    setScores((current) =>
      current.map((score, i) =>
        i === index
          ? { ...score, [field]: value }
          : score
      )
    );

    setError("");
    setSuccess("");
  }

  async function saveVideo() {
    if (saving || correcting || !videoId) return;
    setError("");
    setSuccess("");

    const selected = scores.map(
      (score) => score.playerId
    );

    if (selected.some((id) => !id)) {
      setError(individual ? "Add the rated player to this session." : "Select all four players.");
      return;
    }

    if (new Set(selected).size !== playersPerGame) {
      setError(
        "Each player can only appear once per video."
      );
      return;
    }

    if (
      scores.some(
        (score) =>
          score.rating.trim() === "" ||
          !Number.isFinite(Number(score.rating)) ||
          Number(score.rating) < 0 ||
          Number(score.rating) > 8
      )
    ) {
      setError(
        "Enter a valid PB Vision rating (0–8) for every player."
      );
      return;
    }

    setSaving(true);

    try {
      const response = await fetch(
        "/api/club-rating/videos",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sessionId,
            videoId,
            missedGame,
            scores: scores.map((score) => ({
              playerId: score.playerId,
              rating: Number(score.rating),
            })),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to save video."
        );
      }

      const { gameNumber, alreadySaved, ratingsPublished, renewalsUpdated } = data.result;
      if (alreadySaved) {
        setSuccess(`Game ${gameNumber} was already saved to this session.`);
      } else if (missedGame) {
        const updates = [
          ratingsPublished === 1 && "One player qualified.",
          ratingsPublished > 1 && `${ratingsPublished} players qualified.`,
          renewalsUpdated === 1 && "One renewal deadline updated.",
          renewalsUpdated > 1 && `${renewalsUpdated} renewal deadlines updated.`,
        ].filter(Boolean);
        setSuccess([`Game ${gameNumber} added to this session.`, ...updates].join(" "));
      } else {
        setSuccess(`Game ${gameNumber} saved successfully.`);
      }

      setScores(emptyScores(playersPerGame, players[0]?.id));
      setVideoId(newVideoId());
      setVideosLoading(true);
      await loadVideos();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save video."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <OperationsShell><p className="p-6 text-gray-300">Loading players...</p></OperationsShell>
    );
  }

  const canSave =
    !saving &&
    !correcting &&
    players.length >= playersPerGame &&
    Boolean(videoId) &&
    session?.id === sessionId &&
    ["scheduled", "in_progress", "completed"].includes(
      session?.status ?? ""
    );

  return (
    <OperationsShell>
    <div className="mx-auto max-w-4xl px-4 py-8 text-white sm:px-6">
      <a
        href={`/admin/club-rating/sessions/${sessionId}`}
        className="text-sm font-medium text-blue-400 hover:text-blue-300 hover:underline"
      >
        ← Back to Session
      </a>

      <div className="mt-6">
        <h1 className="text-3xl font-bold tracking-tight text-white">
          {missedGame ? "Add Missed Game" : "PB Vision Score Entry"}
        </h1>

        {session && (
          <p className="mt-2 text-gray-400">
            {session.session_name ||
              "Club Rating Session"}
            {" — "}
            {session.session_date}
          </p>
        )}

        <p className="mt-4 max-w-3xl text-sm leading-6 text-gray-400">
          {individual
            ? "Enter the rated player’s PB Vision score for each game. Six rated games make a qualifying session."
            : "Select four players from the session roster and enter their PB Vision game ratings."}
        </p>
      </div>

      <div className="mt-8 overflow-hidden rounded-2xl border border-gray-700 bg-[#18181b] shadow-xl">
        <div className="border-b border-gray-700 px-6 py-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold text-white">
                {missedGame ? "Missed PB Vision Game" : "New Video"}
              </h2>

              <p className="mt-1 text-sm text-gray-400">
                {individual ? "One rating per game." : "Enter ratings for all four players."}
              </p>
            </div>

            <span className="rounded-full border border-blue-800 bg-blue-950 px-3 py-1 text-xs font-medium text-blue-300">
              {individual ? "1 Rated Player" : "4 Players"}
            </span>
          </div>

          <p className="mt-4 break-all text-xs text-gray-500">
            Video ID: {videoId}
          </p>
        </div>

        <div className="px-6 py-2">
          {scores.map((score, index) => (
            <div
              key={index}
              className="grid gap-4 border-b border-gray-700 py-6 last:border-b-0 md:grid-cols-2"
            >
              <div>
                <label
                  htmlFor={`player-${index}`}
                  className={labelClass}
                >
                  {individual ? "Rated Player" : `Player ${index + 1}`}
                </label>

                <select
                  id={`player-${index}`}
                  value={score.playerId}
                  onChange={(e) =>
                    updateScore(
                      index,
                      "playerId",
                      e.target.value
                    )
                  }
                  disabled={saving || individual}
                  className={inputClass}
                >
                  <option value="" style={{ color: "#111827", backgroundColor: "#ffffff" }}>
  Select Player
</option>
                  {players.map((player) => (
                    <option
                      key={player.id}
                      value={player.id}
                      style={{ color: "#111827", backgroundColor: "#ffffff" }}
                      disabled={scores.some(
                        (s, i) =>
                          i !== index &&
                          s.playerId === player.id
                      )}
                    >
                      {player.full_name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor={`rating-${index}`}
                  className={labelClass}
                >
                  PB Vision Rating
                </label>

                <input
                  id={`rating-${index}`}
                  type="number"
                  min="0"
                  max="8"
                  step="0.001"
                  value={score.rating}
                  onChange={(e) =>
                    updateScore(
                      index,
                      "rating",
                      e.target.value
                    )
                  }
                  disabled={saving}
                  placeholder="e.g. 3.850"
                  className={inputClass}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-gray-700 bg-[#202024] px-6 py-6">
          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-800 bg-red-950/50 p-4 text-sm text-red-200"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-green-800 bg-green-950/50 p-4 text-sm text-green-200"
            >
              {success}
            </div>
          )}

          <button
            type="button"
            onClick={saveVideo}
            disabled={!canSave}
            className="w-full rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            {saving
              ? "Saving..."
              : missedGame ? "Save Missed Game" : "Save Game"}
          </button>

          {players.length < playersPerGame && (
            <p className="mt-4 text-sm text-amber-400">
              {individual
                ? "Add the rated player on the session page to enter scores."
                : "At least four attended players are required."}
            </p>
          )}

          {session &&
            !["scheduled", "in_progress", "completed"].includes(
              session.status
            ) && (
              <p className="mt-4 text-sm text-amber-400">
                This session is not accepting new scores.
              </p>
            )}

          <p className="mt-4 text-xs leading-5 text-gray-500">
            {missedGame
              ? "The game counts on the original session date. Club Rating checks qualification and renewal as soon as you save."
              : "Official Club Ratings are calculated when the session is completed."}
          </p>
        </div>
      </div>

      <section id="recorded-videos" className="mt-8 scroll-mt-6 overflow-hidden rounded-2xl border border-gray-700 bg-[#18181b]">
        <div className="border-b border-gray-700 px-6 py-5">
          <h2 className="text-xl font-semibold">Recorded Videos</h2>
          <p className="mt-1 text-sm text-gray-400">
            Review recorded games and correct individual ratings. Games can also be removed before a session is completed.
          </p>
        </div>
        <div className="space-y-4 p-6">
          {videosLoading && <p className="text-gray-400">Loading videos...</p>}
          {!videosLoading && videos.length === 0 && (
            <p className="text-gray-400">No videos recorded yet.</p>
          )}
          {videos.map((video) => (
            <div key={video.videoId} className="rounded-xl border border-gray-700 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Game {video.gameNumber}</h3>
                  <p className="break-all text-xs text-gray-500">{video.videoId}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                {session && ["scheduled", "in_progress", "completed"].includes(session.status) &&
                  editingVideo !== video.videoId && deletingVideo?.videoId !== video.videoId && (
                    <button type="button" onClick={() => beginEdit(video)}
                      disabled={correcting || saving}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500 disabled:opacity-50">
                      Edit Scores
                    </button>
                  )}
                {session && ["scheduled", "in_progress"].includes(session.status) && deletingVideo?.videoId !== video.videoId && (
                  <button type="button" disabled={correcting || saving}
                    onClick={() => { setEditingVideo(null); setDeletingVideo(video); setDeleteReason(""); setError(""); setSuccess(""); }}
                    className="rounded-lg border border-red-600 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-950 disabled:opacity-50">
                    Delete Game
                  </button>
                )}
                </div>
              </div>
              {deletingVideo?.videoId === video.videoId && (
                <div className="mb-4 space-y-3 rounded-lg border border-red-700 bg-red-950/30 p-4">
                  <p className="font-semibold">Remove Game {video.gameNumber}?</p>
                  <p className="text-sm text-gray-300">All {video.scores.length} recorded player score(s) for this game will be removed from the session. An audit copy is retained.</p>
                  <label className={labelClass} htmlFor="delete-game-reason">Reason (10–500 characters)</label>
                  <textarea id="delete-game-reason" className={inputClass} value={deleteReason} maxLength={500} rows={2}
                    disabled={correcting} onChange={(event) => setDeleteReason(event.target.value)} placeholder="For example, duplicate or wrong game" />
                  <div className="flex flex-wrap gap-3">
                    <button type="button" disabled={correcting || saving || deleteReason.trim().length < 10}
                      onClick={deleteGame} className="rounded-lg bg-red-700 px-4 py-2 font-semibold hover:bg-red-600 disabled:opacity-50">
                      {correcting ? "Removing..." : "Confirm Delete"}
                    </button>
                    <button type="button" disabled={correcting} onClick={() => { setDeletingVideo(null); setDeleteReason(""); setError(""); }}
                      className="rounded-lg border border-gray-600 px-4 py-2 hover:bg-gray-800">Cancel</button>
                  </div>
                  {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
                </div>
              )}
              {editingVideo === video.videoId ? (
                <div className="space-y-4">
                  {editScores.map((score, index) => (
                    <div key={score.playerId} className="grid gap-3 sm:grid-cols-2 sm:items-center">
                      <span className="text-gray-200">
                        {players.find((p) => p.id === score.playerId)?.full_name ?? score.playerId}
                      </span>
                      <input aria-label={`Correct rating for player ${index + 1}`}
                        type="number" min="0" max="8" step="0.001"
                        value={score.rating} disabled={correcting}
                        onChange={(event) => setEditScores((current) => current.map((item, i) =>
                          i === index ? { ...item, rating: event.target.value } : item
                        ))}
                        className={inputClass} />
                    </div>
                  ))}
                  <label className={labelClass} htmlFor="correction-reason">
                    Correction reason (10–500 characters)
                  </label>
                  <textarea id="correction-reason" value={reason} maxLength={500}
                    onChange={(event) => setReason(event.target.value)}
                    disabled={correcting} rows={3} className={inputClass}
                    placeholder="Explain what was entered incorrectly" />
                  <div className="flex flex-wrap gap-3">
                    <button type="button" onClick={saveCorrection} disabled={correcting || saving}
                      className="rounded-lg bg-blue-600 px-4 py-2 font-semibold hover:bg-blue-500 disabled:opacity-50">
                      {correcting ? "Saving correction..." : "Save Correction"}
                    </button>
                    <button type="button" disabled={correcting}
                      onClick={() => { setEditingVideo(null); setError(""); }}
                      className="rounded-lg border border-gray-600 px-4 py-2 hover:bg-gray-800">
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {video.scores.map((score) => (
                    <div key={score.playerId} className="flex justify-between gap-3 rounded-lg bg-gray-900 px-3 py-2 text-sm">
                      <span>{players.find((p) => p.id === score.playerId)?.full_name ?? score.playerId}</span>
                      <span className="font-semibold tabular-nums">{score.rating.toFixed(3)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
      {(error || success) && (
        <div className="mt-4" role="status">
          {error && <p className="text-red-300">{error}</p>}
          {success && <p className="text-green-300">{success}</p>}
        </div>
      )}
    </div>
    </OperationsShell>
  );
}
