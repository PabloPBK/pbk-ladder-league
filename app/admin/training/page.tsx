"use client";
import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import {
  audiences,
  eligible,
  inLocation,
  type Audience,
  type Employee,
} from "@/lib/data/training-audience";
type Video = { id: string; title: string };
type State = {
  uid: string;
  manager: boolean;
  videos: Video[];
  people: Employee[];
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
                  disabled={busy}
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
                <TrainingRoster
                  key={current.id}
                  people={state.people}
                  assigned={assigned}
                  busy={busy}
                  assign={(audience, users, reset) =>
                    run(async () => {
                      const { added } = await request({
                        action: "assign",
                        id: current.id,
                        users,
                        audience,
                      });
                      reset();
                      return added
                        ? "Assigned “" +
                            current.title +
                            "” to " +
                            added +
                            (added === 1 ? " employee." : " employees.")
                        : "Everyone selected already has this video.";
                    })
                  }
                />
              </section>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

function TrainingRoster({
  people,
  assigned,
  busy,
  assign,
}: {
  people: Employee[];
  assigned: State["rows"];
  busy: boolean;
  assign: (
    audience: Audience,
    users: string[],
    reset: () => void,
  ) => Promise<void>;
}) {
  const [audience, choose] = useState<Audience>("individual");
  const [selected, check] = useState<string[]>([]);
  const roster = (group: Audience) =>
    eligible(
      people,
      group,
      assigned.map((row) => row.user_id),
    );
  const available = roster(audience);
  const recipients = available
    .filter((p) => selected.includes(p.id))
    .map((p) => p.id);
  const scoped = assigned.filter((row) => {
    const person = people.find((p) => p.id === row.user_id);
    return (
      audience === "individual" || (person && inLocation(person, audience))
    );
  });
  const completed = scoped.filter((row) => row.completed_at).length;
  return (
    <>
      <fieldset disabled={busy} className="space-y-4">
        <legend className="font-bold">Assign by location or individual</legend>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {(Object.keys(audiences) as Audience[]).map((group) => (
            <button
              key={group}
              type="button"
              aria-pressed={group === audience}
              onClick={() => {
                choose(group);
                check(
                  group === "individual" ? [] : roster(group).map((p) => p.id),
                );
              }}
              className="rounded-xl border border-white/20 p-3 text-left font-bold aria-pressed:border-yellow-400 aria-pressed:bg-yellow-400/10 aria-pressed:text-yellow-300"
            >
              {audiences[group]}
              <span className="block text-sm font-normal">
                {roster(group).length} available
              </span>
            </button>
          ))}
        </div>
        <p className="text-sm text-slate-300">
          Location groups include active employees assigned to those clubs
          today. Shared logins and existing assignments are skipped. New hires
          can be added later.
        </p>
        {available.length > 0 ? (
          <>
            <div className="flex justify-between gap-2">
              <strong aria-live="polite">{recipients.length} selected</strong>
              <button
                className="text-yellow-300"
                onClick={() =>
                  check(
                    recipients.length === available.length
                      ? []
                      : available.map((p) => p.id),
                  )
                }
              >
                {recipients.length === available.length
                  ? "Clear selection"
                  : "Select all"}
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {available.map((person) => (
                <label
                  key={person.id}
                  className="flex items-center gap-3 rounded-lg border border-white/10 p-3"
                >
                  <input
                    type="checkbox"
                    className="size-5 accent-yellow-400"
                    checked={selected.includes(person.id)}
                    onChange={(e) =>
                      check(
                        e.target.checked
                          ? [...selected, person.id]
                          : selected.filter((id) => id !== person.id),
                      )
                    }
                  />
                  <span className="min-w-0 break-words">
                    {person.name}
                    <small className="block text-slate-300">
                      {person.shared ? "Shared login · " : ""}
                      {person.facilities
                        .map((code) => audiences[code])
                        .join(" · ") || "No location assigned"}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <button
              disabled={!recipients.length || busy}
              className={button}
              onClick={() => void assign(audience, recipients, () => check([]))}
            >
              Assign to {recipients.length}{" "}
              {recipients.length === 1 ? "employee" : "employees"}
            </button>
          </>
        ) : (
          <p>No new recipients in this group.</p>
        )}
      </fieldset>
      <h3 className="border-t border-white/20 pt-4 font-bold">
        {audience === "individual" ? "All assignments" : audiences[audience]} ·{" "}
        {completed} of {scoped.length} completed
      </h3>
      {scoped.map((row) => (
        <div
          key={row.user_id}
          className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3"
        >
          <span>
            {people.find((p) => p.id === row.user_id)?.name ||
              "Former employee " + row.user_id.slice(0, 8)}
          </span>
          <span
            className={
              row.completed_at ? "text-emerald-300" : "text-yellow-300"
            }
          >
            {row.completed_at
              ? "Completed " + date(row.completed_at)
              : "Pending · assigned " + date(row.assigned_at)}
          </span>
        </div>
      ))}
    </>
  );
}
