"use client";
import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
type Video = { id: string; title: string };
type State = {
  uid: string;
  manager: boolean;
  videos: Video[];
  people: { id: string; name: string; active: boolean }[];
  rows: {
    user_id: string;
    video_id: string;
    completed_at: string | null;
    assigned_at: string;
  }[];
};
async function request(body?: object) {
  const res = await fetch(
    "/api/training",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (res.redirected) throw Error("Please sign in again.");
  const value = await res.json();
  if (!res.ok) throw Error(value.error || "Could not save.");
  return value;
}
const panel = "rounded-2xl border border-white/15 bg-slate-900 p-5 space-y-4";
const button =
  "rounded-xl bg-yellow-400 px-4 py-2 font-bold text-black disabled:opacity-50 hover:bg-yellow-300";
const field =
  "w-full rounded-xl border border-white/20 bg-slate-950 p-3 text-white";
const date = (d: string) => new Date(d).toLocaleString();
export default function Training() {
  const [state, set] = useState<State>();
  const [busy, work] = useState(false);
  const [note, say] = useState("Loading training…");
  const [selected, select] = useState("");
  const [playing, play] = useState<{ video: Video; url: string }>();
  const [ended, end] = useState(false);
  useEffect(() => {
    let live = true;
    request()
      .then((data) => {
        if (live) {
          set(data);
          say("");
        }
      })
      .catch(() => {
        if (live)
          say("Could not load training. Check your staff sign-in and refresh.");
      });
    return () => {
      live = false;
    };
  }, []);
  async function run(fn: () => Promise<string>) {
    work(true);
    say("");
    try {
      const message = await fn();
      set(await request());
      say(message);
    } catch (e) {
      say(e instanceof Error ? e.message : "Please retry.");
    } finally {
      work(false);
    }
  }
  function watch(video: Video) {
    void run(async () => {
      const { url } = await request({ action: "play", id: video.id });
      end(false);
      play({ video, url });
      window.scrollTo(0, 0);
      return "";
    });
  }
  const mine = state?.rows.filter((r) => r.user_id === state.uid) || [];
  const current =
    state?.videos.find((v) => v.id === selected) || state?.videos[0];
  const assigned = state?.rows.filter((r) => r.video_id === current?.id) || [];
  const available =
    state?.people.filter(
      (p) => p.active && !assigned.some((r) => r.user_id === p.id),
    ) || [];
  return (
    <AppLayout
      title="Training Center"
      description="Staff learning and completion records"
    >
      <div className="mx-auto max-w-5xl space-y-5 text-white">
        <div
          role="status"
          className="sticky top-2 z-10 rounded-xl bg-slate-950 text-yellow-300 empty:hidden"
        >
          {note}
        </div>
        {playing && (
          <section className={panel}>
            <div className="flex justify-between">
              <h2 className="text-xl font-bold">{playing.video.title}</h2>
              <button onClick={() => play(undefined)}>Close ×</button>
            </div>
            <video
              key={playing.url}
              controls
              playsInline
              className="max-h-[55vh] w-full bg-black"
              src={playing.url}
              onEnded={() => end(true)}
              onError={() =>
                say("Cannot play video. Reopen it or check the MP4 format.")
              }
            />
            {mine.some(
              (r) => r.video_id === playing.video.id && !r.completed_at,
            ) && (
              <>
                <p>
                  After playback ends, confirm you’ve completed this training.
                </p>
                <button
                  className={button}
                  disabled={!ended || busy}
                  onClick={() =>
                    run(async () => {
                      await request({
                        action: "complete",
                        id: playing.video.id,
                      });
                      play(undefined);
                      return "Completion recorded.";
                    })
                  }
                >
                  Confirm completion
                </button>
              </>
            )}
          </section>
        )}
        {state && (
          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">
                My training · {mine.filter((r) => r.completed_at).length} of{" "}
                {mine.length} complete
              </h2>
              <button
                disabled={busy}
                onClick={() => run(async () => "Updated.")}
              >
                Refresh ↻
              </button>
            </div>
            {!mine.length && (
              <p className="text-slate-300">You have no assigned videos yet.</p>
            )}
            {mine.map((r) => {
              const v = state.videos.find((x) => x.id === r.video_id);
              return (
                v && (
                  <div
                    key={v.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4"
                  >
                    <div>
                      <strong>{v.title}</strong>
                      <p
                        className={
                          r.completed_at
                            ? "text-emerald-300"
                            : "text-yellow-300"
                        }
                      >
                        {r.completed_at
                          ? "Completed " + date(r.completed_at)
                          : "Assigned " + date(r.assigned_at)}
                      </p>
                    </div>
                    <button
                      disabled={busy}
                      className={button}
                      onClick={() => watch(v)}
                    >
                      {r.completed_at ? "Review" : "Watch"}
                    </button>
                  </div>
                )
              );
            })}
          </section>
        )}
        {state?.manager && (
          <>
            <form
              className={panel}
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fields = new FormData(form);
                const file = fields.get("file") as File;
                void run(async () => {
                  if (file.type !== "video/mp4" || !file.size)
                    throw Error("Select a non-empty MP4 video.");
                  if (file.size > 10_000_000_000)
                    throw Error("Select an MP4 video of 10 GB or less.");
                  const { Upload } = await import("tus-js-client");
                  const { id, token } = await request({ action: "upload" });
                  const host = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(
                    ".supabase.co",
                    ".storage.supabase.co",
                  );
                  await new Promise<void>((resolve, reject) =>
                    new Upload(file, {
                      endpoint: host + "/storage/v1/upload/resumable/sign",
                      headers: {
                        "x-signature": token,
                        apikey:
                          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
                      },
                      chunkSize: 6 * 1024 * 1024,
                      retryDelays: [0, 1000, 3000, 5000],
                      storeFingerprintForResuming: false,
                      metadata: {
                        bucketName: "staff-training",
                        objectName: id + ".mp4",
                        contentType: "video/mp4",
                        cacheControl: "0",
                      },
                      onProgress: (n, total) =>
                        say(
                          "Uploading " +
                            Math.floor((n * 100) / total) +
                            "% · Keep this tab open",
                        ),
                      onError: (error) =>
                        reject(
                          Error(
                            "originalResponse" in error &&
                              error.originalResponse?.getStatus() === 413
                              ? "This video exceeds the Supabase project file size limit. Check Storage settings."
                              : "Upload failed. Check your connection and try again.",
                          ),
                        ),
                      onSuccess: () => resolve(),
                    }).start(),
                  );
                  await request({
                    action: "publish",
                    id,
                    title: fields.get("title"),
                  });
                  select(id);
                  form.reset();
                  return "Video added. Choose employees below.";
                });
              }}
            >
              <h2 className="text-xl font-bold">Upload a training video</h2>
              <input
                className={field}
                name="title"
                placeholder="Video title"
                aria-label="Video title"
                required
                pattern=".*\S.*"
                maxLength={160}
              />
              <label className="block">
                MP4 · Up to 10 GB per video
                <input
                  className={field}
                  name="file"
                  type="file"
                  accept="video/mp4"
                  required
                />
              </label>
              <button disabled={busy} className={button}>
                Upload video
              </button>
            </form>
            {current && (
              <section className={panel}>
                <h2 className="text-xl font-bold">Assignments & completion</h2>
                <select
                  aria-label="Training video"
                  className={field}
                  value={current.id}
                  onChange={(e) => select(e.target.value)}
                >
                  {state.videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))}
                </select>
                <button
                  disabled={busy}
                  className="text-yellow-300"
                  onClick={() => watch(current)}
                >
                  ▶ Preview video
                </button>
                <form
                  key={current.id}
                  className="space-y-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const users = new FormData(e.currentTarget).getAll(
                      "employee",
                    );
                    if (!users.length) {
                      say("Select employees first.");
                      return;
                    }
                    void run(async () => {
                      await request({
                        action: "assign",
                        id: current.id,
                        users,
                      });
                      return "Assigned to " + users.length + " employees.";
                    });
                  }}
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    {available.map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          name="employee"
                          value={p.id}
                          className="mr-2 accent-yellow-400"
                        />
                        {p.name}
                      </label>
                    ))}
                  </div>
                  {available.length > 0 && (
                    <button className={button} disabled={busy}>
                      Assign selected
                    </button>
                  )}
                </form>
                <h3 className="font-bold">
                  {assigned.filter((r) => r.completed_at).length} of{" "}
                  {assigned.length} completed
                </h3>
                {assigned.map((r) => (
                  <div
                    key={r.user_id}
                    className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3"
                  >
                    <span>
                      {state.people.find((p) => p.id === r.user_id)?.name ||
                        "Former employee " + r.user_id.slice(0, 8)}
                    </span>
                    <span
                      className={
                        r.completed_at ? "text-emerald-300" : "text-yellow-300"
                      }
                    >
                      {r.completed_at
                        ? "Completed " + date(r.completed_at)
                        : "Pending · assigned " + date(r.assigned_at)}
                    </span>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}
