"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { noShowFacilityName, noShowMaxFiles, noShowMaxFileSize, noShowStartDate } from "@/lib/data/open-play-no-shows";
import { suggestOpenPlayForRoster, type ScheduledOpenPlay } from "@/lib/data/open-play-no-show-schedule";

const dayLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
const timeLabel = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

function sessionLabel(session: ScheduledOpenPlay) {
  const start = timeLabel.format(new Date(`2000-01-01T${session.start}:00Z`));
  const end = timeLabel.format(new Date(`2000-01-01T${session.end}:00Z`));
  return `${start}–${end} · ${session.name}`;
}

type Roster = { file: File; name: string; date: string; time: string; end: string };
type DailyRoster = {
  id: number;
  file: File;
  sessionKey: string;
  result?: { message: string; ok: boolean };
};
type ScheduleResult = { date: string; sessions: (ScheduledOpenPlay & { uploaded: boolean })[]; saved: boolean; error?: string };

const field = "mt-1 block w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-white";

function validRosterFile(file: File) {
  return file.size > 0 && file.size <= noShowMaxFileSize && /\.csv$/i.test(file.name);
}

function scheduledRosterKey(date: string, session: ScheduledOpenPlay) {
  return JSON.stringify([date, session.start, session.end, session.name]);
}

async function importRosters(form: FormData): Promise<string> {
  const result = await fetch("/api/open-play-no-shows/import", { method: "POST", body: form });
  const data = await result.json().catch(() => null);
  if (!result.ok || !data) throw new Error(data?.error || "Unable to import the rosters.");
  const { added, duplicates } = data as { added: number; duplicates: number };
  return added || duplicates
    ? `${added} added to the queue. ${duplicates} already recorded or repeated in these exports.`
    : "Upload recorded. No Accepted players were found in these exports.";
}

export function NoShowImport({ scheduleDates }: { scheduleDates: string[] }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [rosters, setRosters] = useState<Roster[]>([]);
  const [selectedDate, setSelectedDate] = useState("");
  const [uploadVersion, setUploadVersion] = useState(0);
  const [scheduleResult, setScheduleResult] = useState<ScheduleResult | null>(null);
  const [busy, setBusy] = useState(false);
  const nextFileId = useRef(0);
  const [uploadingDate, setUploadingDate] = useState(false);
  const [dailyRosters, setDailyRosters] = useState<Record<string, DailyRoster[]>>({});
  const [dailyErrors, setDailyErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const scheduleDate = scheduleDates.includes(selectedDate) ? selectedDate : scheduleDates[0];
  const schedule = scheduleResult?.date === scheduleDate ? scheduleResult : null;
  const sessions = schedule?.sessions ?? [];
  const trackingAvailable = scheduleDate >= noShowStartDate;
  const importBusy = busy || uploadingDate;
  const dateRosters = dailyRosters[scheduleDate] ?? [];
  const sessionsByKey = new Map(sessions.map((session) => [scheduledRosterKey(scheduleDate, session), session]));
  const outstanding = dateRosters.filter((roster) => !roster.result?.ok);
  const hasAssignments = outstanding.length > 0 && outstanding.every((roster) => sessionsByKey.has(roster.sessionKey));

  useEffect(() => {
    const controller = new AbortController();
    async function loadSchedule() {
      try {
        const response = await fetch(`/api/open-play-no-shows/schedule?date=${encodeURIComponent(scheduleDate)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const data: Pick<ScheduleResult, "sessions" | "saved"> = await response.json();
        if (!controller.signal.aborted) setScheduleResult({ ...data, date: scheduleDate });
      } catch {
        if (!controller.signal.aborted) {
          setScheduleResult({
            date: scheduleDate, sessions: [], saved: false,
            error: "Could not load the schedule. You can enter the session details manually.",
          });
        }
      }
    }
    void loadSchedule();
    return () => controller.abort();
  }, [scheduleDate, uploadVersion]);

  function updateRoster(index: number, details: Partial<Omit<Roster, "file">>) {
    setRosters((current) => current.map((roster, i) => i === index ? { ...roster, ...details } : roster));
  }

  function refreshAfterUpload() {
    setUploadVersion((version) => version + 1);
    router.refresh();
  }

  function updateDateRosters(date: string, update: (rosters: DailyRoster[]) => DailyRoster[]) {
    setDailyRosters((current) => ({ ...current, [date]: update(current[date] ?? []) }));
  }

  function addDailyFiles(files: File[]) {
    if (importBusy || !trackingAvailable || !sessions.length || !files.length) return;
    const invalid = files.filter((file) => !validRosterFile(file));
    setDailyErrors((current) => ({
      ...current,
      [scheduleDate]: invalid.length ? `Choose a non-empty CSV under 500 KB for: ${invalid.map((file) => file.name).join(", ")}.` : "",
    }));
    const picked = files.filter(validRosterFile).map((file) => {
      const session = suggestOpenPlayForRoster(file.name, sessions);
      return { id: ++nextFileId.current, file, sessionKey: session ? scheduledRosterKey(scheduleDate, session) : "" };
    });
    updateDateRosters(scheduleDate, (current) => [...current, ...picked]);
  }

  async function uploadDailyRosters() {
    if (importBusy || !trackingAvailable || !hasAssignments) return;
    const date = scheduleDate;
    setUploadingDate(true);
    let updated = false;
    // Each file has its own result, so one bad export does not block the rest of the date.
    try {
      for (const roster of outstanding) {
        const session = sessionsByKey.get(roster.sessionKey);
        if (!session) continue;
        const form = new FormData();
        form.set("file", roster.file);
        form.set("session_name", session.name);
        form.set("session_date", date);
        form.set("session_time", session.start);
        form.set("session_end", session.end);
        // The schedule picker only contains previous Pacific dates.
        form.set("completed", "yes");
        let result: DailyRoster["result"];
        try {
          result = { message: await importRosters(form), ok: true };
          updated = true;
        } catch (failure) {
          result = { message: failure instanceof Error ? failure.message : "Unable to import the roster.", ok: false };
        }
        updateDateRosters(date, (current) => current.map((item) => item.id === roster.id ? { ...item, result } : item));
      }
    } finally {
      setUploadingDate(false);
      if (updated) refreshAfterUpload();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (importBusy || !rosters.length) return;
    const form = new FormData(event.currentTarget);
    rosters.forEach(({ file }) => form.append("file", file));
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setMessage(await importRosters(form));
      formRef.current?.reset();
      setRosters([]);
      refreshAfterUpload();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Unable to import the rosters.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
      <h2 className="text-xl font-bold">Import PodPlay rosters</h2>
      <p className="mt-2 text-sm text-zinc-300">
        Choose a date and add its PodPlay roster CSVs together.
        Only rows marked Accepted enter the {noShowFacilityName} review queue.
      </p>
      <div className="mt-5 space-y-3 rounded-lg border border-zinc-700 p-4">
        <label className="block max-w-xs text-sm font-semibold">Scheduled open plays
          <select value={scheduleDate} disabled={importBusy} onChange={(event) => setSelectedDate(event.target.value)} className={field}>
            {scheduleDates.map((date) => (
              <option key={date} value={date}>
                {dayLabel.format(new Date(date + "T00:00:00Z"))}
              </option>
            ))}
          </select>
        </label>
        {!trackingAvailable && <p className="text-sm text-zinc-400">
          CSV tracking starts {dayLabel.format(new Date(noShowStartDate + "T00:00:00Z"))}.
        </p>}
        {!schedule || schedule.error || !schedule.saved || sessions.length === 0 ? (
          <p role="status" className="text-sm text-zinc-300">
            {!schedule ? "Loading open plays…" : schedule.error ?? (!schedule.saved
              ? "No published schedule is available for this date."
              : "No open plays were scheduled for this date.")}
          </p>
        ) : (
          <>
            {trackingAvailable && (
              <div className="space-y-3">
                <label className="block rounded-lg border border-dashed border-blue-400/60 p-4 text-sm text-zinc-200"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    addDailyFiles(Array.from(event.dataTransfer.files));
                  }}>
                  <span className="block font-semibold text-white">Drop CSVs for this date or choose files</span>
                  <input type="file" multiple accept=".csv,text/csv" disabled={importBusy} className={field}
                    onChange={(event) => {
                      addDailyFiles(Array.from(event.currentTarget.files ?? []));
                      event.currentTarget.value = "";
                    }} />
                </label>
                {dailyErrors[scheduleDate] && <p role="alert" className="text-sm text-red-300">{dailyErrors[scheduleDate]}</p>}
                {dateRosters.length > 0 && (
                  <>
                    <p className="text-sm text-zinc-300">Confirm the scheduled open play for each file before uploading.</p>
                    <ul className="space-y-2">
                      {dateRosters.map((roster) => (
                        <li key={roster.id} className="space-y-2 rounded-lg border border-zinc-700 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <label className="min-w-0 flex-1 text-sm text-zinc-200">
                              <span className="block break-all font-semibold">{roster.file.name}</span>
                              <select value={roster.sessionKey} disabled={importBusy || roster.result?.ok} className={field}
                                onChange={(event) => {
                                  const sessionKey = event.target.value;
                                  updateDateRosters(scheduleDate, (current) => current.map((item) =>
                                    item.id === roster.id ? { ...item, sessionKey, result: undefined } : item));
                                }}>
                                <option value="" disabled>Choose scheduled open play</option>
                                {sessions.map((session) => {
                                  const key = scheduledRosterKey(scheduleDate, session);
                                  return <option key={key} value={key}>{sessionLabel(session)}</option>;
                                })}
                              </select>
                            </label>
                            <button type="button" disabled={importBusy} className="mt-6 px-2 py-2 text-sm text-blue-300 disabled:opacity-50"
                              aria-label={`Remove ${roster.file.name}`} onClick={() => updateDateRosters(scheduleDate, (current) =>
                                current.filter((item) => item.id !== roster.id))}>Remove</button>
                          </div>
                          {roster.result && (
                            <p role={roster.result.ok ? "status" : "alert"} className={`text-sm ${roster.result.ok ? "text-green-300" : "text-red-300"}`}>
                              {roster.result.message}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                    <button type="button" disabled={importBusy || !hasAssignments} onClick={() => void uploadDailyRosters()}
                      className="rounded-lg bg-blue-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-blue-400 disabled:opacity-50">
                      {uploadingDate ? "Uploading CSVs…" : "Upload selected CSVs"}
                    </button>
                  </>
                )}
              </div>
            )}
            <ul className="divide-y divide-zinc-800">
              {sessions.map((session) => (
                <li key={scheduledRosterKey(scheduleDate, session)} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <span className="text-zinc-300">{sessionLabel(session)}</span>
                  {trackingAvailable && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${session.uploaded
                      ? "bg-emerald-950 text-emerald-200" : "bg-amber-950 text-amber-200"}`}>
                      {session.uploaded ? "Uploaded" : "Missing CSV"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <details className="mt-5 rounded-lg border border-zinc-700 p-4">
        <summary className="cursor-pointer text-sm font-semibold text-blue-300">Enter session details manually</summary>
        <form ref={formRef} onSubmit={submit} className="mt-5 space-y-4">
          <fieldset disabled={importBusy} className="space-y-4">
            <div className="max-w-xl">
              <label className="block text-sm font-semibold">PodPlay CSV exports
                <input type="file" accept=".csv,text/csv" multiple className={field} onChange={(event) => {
                  const selected = Array.from(event.target.files ?? []);
                  setMessage("");
                  if (selected.length > noShowMaxFiles || selected.some((file) => !validRosterFile(file))) {
                    setRosters([]);
                    event.target.value = "";
                    setError("Choose up to five non-empty CSV files, each under 500 KB.");
                    return;
                  }
                  setRosters(selected.map((file) => ({ file, name: "", date: "", time: "", end: "" })));
                  setError("");
                }} />
              </label>
            </div>
            {rosters.map(({ file, name, date, time, end }, index) => (
              <fieldset key={`${file.name}-${file.lastModified}-${index}`} className="grid gap-3 rounded-lg border border-zinc-700 px-4 pb-4 pt-2 sm:grid-cols-3">
                <legend className="max-w-full break-all px-1 text-sm font-semibold">{file.name}</legend>
                {sessions.length > 0 && trackingAvailable && (
                  <label className="block text-sm sm:col-span-3">Fill details from the schedule
                    <select className={field} value={date === scheduleDate
                      ? String(sessions.findIndex((session) => session.name === name && session.start === time && session.end === end)) : "-1"}
                      onChange={(event) => {
                        const session = sessions[Number(event.target.value)];
                        if (session) updateRoster(index, { name: session.name, date: scheduleDate, time: session.start, end: session.end });
                      }}>
                      <option value="-1" disabled>Choose a scheduled open play</option>
                      {sessions.map((session, sessionIndex) => (
                        <option key={sessionLabel(session)} value={sessionIndex}>{sessionLabel(session)}</option>
                      ))}
                    </select>
                  </label>
                )}
                <input type="hidden" name="session_end" value={end} />
                <label className="block text-sm">Open-play name
                  <input name="session_name" value={name} onChange={(event) => updateRoster(index, { name: event.target.value, end: "" })} className={field} placeholder="e.g. Beginner Open Play" required maxLength={160} />
                </label>
                <label className="block text-sm">Session date
                  <input name="session_date" type="date" value={date} onChange={(event) => updateRoster(index, { date: event.target.value, end: "" })} className={field} required min={noShowStartDate} />
                </label>
                <label className="block text-sm">Start time at the facility
                  <input name="session_time" type="time" value={time} onChange={(event) => updateRoster(index, { time: event.target.value, end: "" })} className={field} required />
                </label>
              </fieldset>
            ))}
            {rosters.length > 0 && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="completed" value="yes" required />
              I confirmed these open plays have ended.
            </label>}
          </fieldset>
          <button type="submit" disabled={!rosters.length || importBusy} className="rounded-lg bg-blue-500 px-5 py-2.5 font-bold text-zinc-950 hover:bg-blue-400 disabled:opacity-50">
            {busy ? "Importing…" : "Import CSVs"}
          </button>
          {message && <p role="status" className="text-sm font-semibold text-green-300">{message}</p>}
          {error && <p role="alert" className="text-sm font-semibold text-red-300">{error}</p>}
        </form>
      </details>
    </section>
  );
}
