"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { noShowFacilityName, noShowMaxFileSize, noShowStartDate, validNoShowDate } from "@/lib/data/open-play-no-shows";

type Roster = {
  id: number;
  file: File;
  result?: { message: string; ok: boolean };
};

const field = "mt-1 block w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-white";

function isCsv(file: File) {
  return file.size > 0 && file.size <= noShowMaxFileSize && /\.csv$/i.test(file.name);
}

async function uploadRoster(date: string, file: File, completed: boolean) {
  const form = new FormData();
  form.set("open_play_date", date);
  form.set("file", file);
  if (completed) form.set("completed", "yes");
  const response = await fetch("/api/open-play-no-shows/import", { method: "POST", body: form });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Unable to import this CSV.");

  const { added, duplicates } = data as { added: number; duplicates: number };
  return added || duplicates
    ? `${added} added to the queue. ${duplicates} already recorded for this date.`
    : "Uploaded. No Accepted players were found in this CSV.";
}

export function NoShowImport({ defaultDate, today }: { defaultDate: string; today: string }) {
  const router = useRouter();
  const nextFileId = useRef(0);
  const [date, setDate] = useState(defaultDate);
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dailyRosters, setDailyRosters] = useState<Record<string, Roster[]>>({});
  const [dailyErrors, setDailyErrors] = useState<Record<string, string>>({});
  const validDate = validNoShowDate(date) && date <= today;
  const canUpload = validDate && (date !== today || completed);
  const rosters = dailyRosters[date] ?? [];
  const pending = rosters.filter((roster) => !roster.result?.ok);

  function updateRosters(update: (current: Roster[]) => Roster[]) {
    setDailyRosters((current) => ({ ...current, [date]: update(current[date] ?? []) }));
  }

  function addFiles(files: File[]) {
    if (busy || !validDate || !files.length) return;
    const invalid = files.filter((file) => !isCsv(file));
    const picked = files.filter(isCsv).map((file) => ({ id: ++nextFileId.current, file }));
    setDailyErrors((current) => ({
      ...current,
      [date]: invalid.length ? `Choose a non-empty CSV under 500 KB for: ${invalid.map((file) => file.name).join(", ")}.` : "",
    }));
    updateRosters((current) => [...current, ...picked]);
  }

  async function uploadFiles() {
    if (busy || !canUpload || !pending.length) return;
    setBusy(true);
    let imported = false;
    try {
      // Individual requests keep large batches retryable without resending successful files.
      for (const roster of pending) {
        let result: Roster["result"];
        try {
          result = { message: await uploadRoster(date, roster.file, date === today && completed), ok: true };
          imported = true;
        } catch (error) {
          result = { message: error instanceof Error ? error.message : "Unable to import this CSV.", ok: false };
        }
        updateRosters((current) => current.map((item) => item.id === roster.id ? { ...item, result } : item));
      }
    } finally {
      setBusy(false);
      if (imported) router.refresh();
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 sm:p-6">
      <h2 className="text-xl font-bold">Import daily PodPlay rosters</h2>
      <p className="mt-2 text-sm text-zinc-300">
        Add the CSVs for one completed day at {noShowFacilityName}. The queue uses only Accepted rows and adds one review per player for that date.
      </p>

      <div className="mt-5 space-y-4">
        <label className="block max-w-xs text-sm font-semibold">Open-play date
          <input type="date" value={date} min={noShowStartDate} max={today} disabled={busy} className={field}
            onChange={(event) => {
              setDate(event.target.value);
              setCompleted(false);
            }} />
        </label>

        <label className="block rounded-lg border border-dashed border-blue-400/60 p-4 text-sm text-zinc-200"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            addFiles(Array.from(event.dataTransfer.files));
          }}>
          <span className="block font-semibold text-white">Drop CSVs for this date or choose files</span>
          <input type="file" multiple accept=".csv,text/csv" disabled={busy || !validDate} className={field}
            onChange={(event) => {
              addFiles(Array.from(event.currentTarget.files ?? []));
              event.currentTarget.value = "";
            }} />
        </label>
        {!validDate && <p role="status" className="text-sm text-amber-300">Choose a completed date to add CSVs.</p>}
        {dailyErrors[date] && <p role="alert" className="text-sm text-red-300">{dailyErrors[date]}</p>}

        {rosters.length > 0 && (
          <>
            <ul className="space-y-2">
              {rosters.map(({ id, file, result }) => (
                <li key={id} className="flex items-start justify-between gap-3 rounded-lg border border-zinc-700 p-3 text-sm">
                  <div className="min-w-0">
                    <p className="break-all font-semibold text-zinc-200">{file.name}</p>
                    {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "mt-1 text-green-300" : "mt-1 text-red-300"}>
                      {result.message}
                    </p>}
                  </div>
                  <button type="button" disabled={busy} aria-label={`Remove ${file.name} from this list`}
                    className="px-2 py-1 text-blue-300 disabled:opacity-50"
                    onClick={() => updateRosters((current) => current.filter((roster) => roster.id !== id))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {date === today && pending.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={completed} disabled={busy}
                  onChange={(event) => setCompleted(event.target.checked)} />
                I confirmed these open plays have ended.
              </label>
            )}
            <button type="button" disabled={busy || !canUpload || !pending.length} onClick={() => void uploadFiles()}
              className="rounded-lg bg-blue-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-blue-400 disabled:opacity-50">
              {busy ? "Uploading CSVs…" : "Upload selected CSVs"}
            </button>
          </>
        )}
      </div>
    </section>
  );
}
