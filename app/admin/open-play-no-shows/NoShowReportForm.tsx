"use client";

import { useState } from "react";

const dateField = "mt-1 block w-full rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-white";

export function NoShowReportForm({ today }: { today: string }) {
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);

  return (
    <form action="/api/open-play-no-shows/report" className="mt-4 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm font-semibold">Start date
          <input type="date" name="start" value={start} required className={dateField}
            onChange={(event) => {
              const value = event.target.value;
              setStart(value);
              if (value > end) setEnd(value);
            }} />
        </label>
        <label className="text-sm font-semibold">End date
          <input type="date" name="end" value={end} min={start || undefined} required className={dateField}
            onChange={(event) => setEnd(event.target.value)} />
        </label>
        <label className="text-sm font-semibold">Filter dates by
          <select name="by" defaultValue="session" className={dateField}>
            <option value="session">Open-play session date</option>
            <option value="recorded">Date staff recorded the action</option>
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button name="format" value="pdf" type="submit"
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500">
          Download PDF
        </button>
        <button name="format" value="csv" type="submit"
          className="rounded-lg border border-zinc-600 px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-zinc-800">
          Download CSV
        </button>
      </div>
    </form>
  );
}
