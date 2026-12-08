"use client";

import { useActionState, useState } from "react";
import { staffFacilities, type StaffFacility } from "@/lib/data/staff-facilities";
import { saveFacilityAssignments } from "./facility-actions";

export function FacilityAssignmentForm({ target, assigned, poulsboRating }: { target: string; assigned: StaffFacility[]; poulsboRating?: boolean }) {
  const [state, save, pending] = useActionState(saveFacilityAssignments, {});
  const [selected, setSelected] = useState(assigned);

  return (
    <form action={save} className="mt-5 space-y-3 border-t border-pbk-line pt-5">
      <input type="hidden" name="target" value={target} />
      {assigned.map((code) => <input key={code} type="hidden" name="previous-facility" value={code} />)}
      <fieldset disabled={pending} className="flex flex-wrap gap-4">
        <legend className="mb-2 text-sm font-semibold">Facility access</legend>
        {staffFacilities.map(({ code, label }) => (
          <label key={code} className="flex min-h-10 items-center gap-2">
            <input type="checkbox" name="facility" value={code} checked={selected.includes(code)}
              onChange={(event) => setSelected(event.target.checked
                ? [...selected, code] : selected.filter((choice) => choice !== code))} />
            {label}
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-pbk-muted">{poulsboRating ? "Poulsbo-only staff can open Club Rating when their role grants it. Other staff tools are blocked." : "Poulsbo’s workspace currently supports tournaments."} Staff without a facility assignment cannot open operational tools.</p>
      <button type="submit" disabled={pending} className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink disabled:opacity-50">
        {pending ? "Saving…" : "Save Facility Access"}
      </button>
      {state.error && <p role="alert" className="text-sm text-red-200">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-green-200">{state.message}</p>}
    </form>
  );
}
