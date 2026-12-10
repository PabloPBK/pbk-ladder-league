"use client";

import { useState, useTransition, type FormEvent } from "react";
import { staffFacilities, type StaffFacility } from "@/lib/data/staff-facilities";
import { saveFacilityAssignments, type FacilityAssignmentResult } from "./facility-actions";

export function FacilityAssignmentForm({ target, assigned, poulsboRating }: { target: string; assigned: StaffFacility[]; poulsboRating?: boolean }) {
  const assignmentKey = [...assigned].sort().join(",");
  const [state, setState] = useState<FacilityAssignmentResult | null>(null);
  const [pending, startTransition] = useTransition();
  const [seenAssignmentKey, setSeenAssignmentKey] = useState(assignmentKey);
  const [saved, setSaved] = useState(assigned);
  const [selected, setSelected] = useState(assigned);

  if (seenAssignmentKey !== assignmentKey) {
    setSeenAssignmentKey(assignmentKey);
    if (saved.length !== assigned.length || saved.some((code) => !assigned.includes(code))) {
      setSaved(assigned);
      setSelected(assigned);
      setState(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const form = new FormData();
    form.set("target", target);
    for (const code of saved) form.append("previous-facility", code);
    for (const code of selected) form.append("facility", code);

    setState(null);
    startTransition(async () => {
      try {
        const result = await saveFacilityAssignments(form);
        if ("facilities" in result) {
          setSaved(result.facilities);
          setSelected(result.facilities);
        }
        setState(result);
      } catch {
        setState({ error: "Unable to verify facility access. Reload before saving again." });
      }
    });
  }

  return (
    <form method="post" onSubmit={submit} className="mt-5 space-y-3 border-t border-pbk-line pt-5">
      <fieldset disabled={pending} className="flex flex-wrap gap-4">
        <legend className="mb-2 text-sm font-semibold">Facility access</legend>
        {staffFacilities.map(({ code, label }) => (
          <label key={code} className="flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={selected.includes(code)} onChange={(event) => {
              const checked = event.currentTarget.checked;
              setSelected((current) => checked ? [...current, code] : current.filter((choice) => choice !== code));
              setState(null);
            }} />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-pbk-muted">{poulsboRating ? "Poulsbo-only staff can open Club Rating when their role grants it. Other staff tools are blocked." : "Poulsbo’s workspace currently supports tournaments."} Staff without a facility assignment cannot open operational tools.</p>
      <button type="submit" disabled={pending} className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink disabled:opacity-50">
        {pending ? "Saving…" : "Save Facility Access"}
      </button>
      {state && ("error" in state ? (
        <p role="alert" className="text-sm text-red-200">{state.error}</p>
      ) : (
        <p role="status" className="text-sm text-green-200">{state.message}</p>
      ))}
    </form>
  );
}
