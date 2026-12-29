"use client";

import { useState } from "react";
import { defaultResponseOptions } from "@/lib/data/staff-messaging";
import { inputClass } from "./messaging-styles";

export function ResponseOptions({ options }: { options?: string[] }) {
  const [enabled, setEnabled] = useState(options?.length === 3);
  const [labels, setLabels] = useState(options?.length === 3 ? [...options] : [...defaultResponseOptions]);
  return <div className="space-y-3 rounded-lg border border-pbk-line p-3">
    <label className="flex min-h-10 items-center gap-2 text-sm font-semibold">
      <input name="enable_responses" type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
      Add three response options
    </label>
    {enabled && <>
      <p className="text-sm text-pbk-muted">Recipients select one response. Choices are editable before sending and responses appear in Sent Messages.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {labels.map((label, index) => <label key={index} className="grid gap-1 text-sm font-semibold">
          Response {index + 1}
          <input className={inputClass} name={"response_option_" + (index + 1)} value={label} required maxLength={60}
            onChange={event => setLabels(previous => previous.map((value, i) => i === index ? event.target.value : value))} />
        </label>)}
      </div>
    </>}
  </div>;
}
