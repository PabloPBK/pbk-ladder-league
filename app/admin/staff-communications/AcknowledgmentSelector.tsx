"use client";

import { useState } from "react";
import { acknowledgmentModes, type AcknowledgmentMode } from "@/lib/data/staff-messaging";
import { inputClass } from "./messaging-styles";

const labels: Record<AcknowledgmentMode, string> = {
  none: "No acknowledgment required",
  all: "All recipients",
  selected: "Selected employees",
};

export type AcknowledgmentOptions = { initialMode?: AcknowledgmentMode; employeeIds?: string[] };
export function AcknowledgmentSelector({ recipients, options, defaultMode = "none" }: {
  recipients: { id: string; name: string }[]; options: AcknowledgmentOptions; defaultMode?: AcknowledgmentMode;
}) {
  const [mode, setMode] = useState<AcknowledgmentMode | undefined>(options.initialMode);
  const [selected, setSelected] = useState(options.employeeIds ?? []);
  const currentMode = mode ?? defaultMode;
  return <fieldset className="space-y-2 rounded-lg border border-pbk-line p-3 text-sm">
    <label className="grid max-w-sm gap-1 font-semibold">Who must acknowledge?
      <select name="acknowledgment_mode" value={currentMode} className={inputClass} onChange={event => {
        const choice = acknowledgmentModes.find(value => value === event.target.value);
        if (choice) {
          setMode(choice);
          setSelected([]);
        }
      }}>
        {acknowledgmentModes.map(value => <option key={value} value={value}>{labels[value]}</option>)}
      </select>
    </label>
    {currentMode === "selected" && (recipients.length > 0
      ? <div className="max-h-48 overflow-y-auto">
        {recipients.map(({id,name}) => <label key={id} className="flex min-h-10 items-center gap-2">
          <input type="checkbox" name="acknowledgment_employee" value={id} checked={selected.includes(id)}
            onChange={event => setSelected(event.target.checked ? [...selected,id] : selected.filter(item => item !== id))} />
          {name}
        </label>)}
      </div>
      : <p className="text-pbk-muted">Add message recipients to choose who must acknowledge.</p>)}
  </fieldset>;
}
