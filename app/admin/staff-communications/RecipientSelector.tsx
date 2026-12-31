"use client";

import { useState } from "react";
import { staffFacilities } from "@/lib/data/staff-facilities";
import { normalizedStaffPosition } from "@/lib/data/staff-positions";
import {
  locationGroups, locationSelection, messageLocation, isRecipientMode, recipientModeFor, recipientModes, resolveMessageAudience, selectRecipientMode,
  type AudienceEmployee, type AudienceSelection,
} from "@/lib/data/staff-messaging";
import { AcknowledgmentSelector, type AcknowledgmentOptions } from "./AcknowledgmentSelector";
import { inputClass, secondaryClass } from "./messaging-styles";

function toggle<T extends string>(values: T[], value: T, checked: boolean) {
  return checked ? [...values, value] : values.filter(item => item !== value);
}

export function RecipientSelector({ audience, saved, acknowledgment, requireByDefault = false }: {
  audience: AudienceEmployee[]; saved?: AudienceSelection; acknowledgment?: AcknowledgmentOptions; requireByDefault?: boolean;
}) {
  const [selection, setSelection] = useState(() => selectRecipientMode(recipientModeFor(saved), saved));
  const mode = selection.audience_mode;
  const recipients = resolveMessageAudience(audience, selection);
  const emailCount = recipients.filter(employee => employee.email_opted_in).length;
  const positions = [...new Set([...audience.map(employee => normalizedStaffPosition(employee.position)), ...selection.audience_positions])]
    .filter(Boolean).sort((a, b) => a.localeCompare(b));
  const employeeIds = new Set(audience.map(employee => employee.id));
  const unavailableEmployees = selection.audience_employees.filter(id => !employeeIds.has(id));
  const canClear = selection.audience_all || selection.audience_facilities.length > 0 ||
    selection.audience_positions.length > 0 || selection.audience_employees.length > 0;

  return <fieldset className="space-y-4 rounded-lg border border-pbk-line p-3 text-sm">
    <legend className="px-1 font-bold">Recipients</legend>
    <div role="group" aria-label="Choose a location" className="grid gap-2 sm:grid-cols-3">
      {locationGroups.map(({label,codes}) => {
        const next = locationSelection(codes);
        const count = resolveMessageAudience(audience, next).length;
        const selected = messageLocation(selection) === label;
        return <button key={label} type="button" aria-pressed={selected} onClick={() => setSelection(next)}
          className={`rounded-xl border px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-pbk-gold ${selected
            ? "border-pbk-gold bg-pbk-gold/10 text-pbk-gold" : "border-pbk-line bg-pbk-background hover:border-pbk-gold"}`}>
          <span className="block font-bold">{label}</span>
          <span className="text-sm text-pbk-muted">{count} {count === 1 ? "recipient" : "recipients"}</span>
        </button>;
      })}
    </div>
    <p className="text-pbk-muted">Choose a location to replace the current selection. Locations come from the Employee Directory. Staff listed at both clubs receive one copy.</p>
    {mode === "facility" && selection.audience_facilities.map(code =>
      <input key={code} type="hidden" name="facility" value={code} />)}
    {mode === "facility" && !selection.audience_facilities.length && <p>Choose a location above.</p>}
    <label className="grid max-w-sm gap-1 font-semibold">Recipient selection mode
      <select name="recipient_mode" value={mode} className={`${inputClass} min-h-11`} onChange={event => {
        const next = event.target.value;
        if (isRecipientMode(next)) setSelection(selectRecipientMode(next));
      }}>
        {recipientModes.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </label>
    {mode === "custom" && <p className="text-pbk-muted">Employees matching any selected facility, position, or individual are included once.</p>}
    <div className={mode === "custom" ? "grid gap-4 sm:grid-cols-2" : "space-y-4"}>
      {mode === "custom" && <fieldset>
        <legend className="mb-1 font-semibold">Facilities</legend>
        {staffFacilities.map(({ code, label }) => <label key={code} className="flex min-h-10 items-center gap-2">
          <input name="facility" value={code} type="checkbox" checked={selection.audience_facilities.includes(code)}
            onChange={event => setSelection({ ...selection, audience_facilities: toggle(selection.audience_facilities, code, event.target.checked) })} />
          {label}
        </label>)}
      </fieldset>}
      {(mode === "position" || mode === "custom") && <fieldset>
        <legend className="mb-1 font-semibold">Job positions</legend>
        {positions.length ? positions.map(position => <label key={position} className="flex min-h-10 items-center gap-2 break-words">
          <input name="position" value={position} type="checkbox" checked={selection.audience_positions.includes(position)}
            onChange={event => setSelection({ ...selection, audience_positions: toggle(selection.audience_positions, position, event.target.checked) })} />
          {position}
        </label>) : <p className="text-pbk-muted">No positions available.</p>}
      </fieldset>}
      {(mode === "individual" || mode === "custom") && <fieldset className="min-w-0 sm:col-span-2">
        <legend className="mb-1 font-semibold">Individual employees</legend>
        <div className="max-h-56 overflow-y-auto">
          {audience.map(employee => <label key={employee.id} className="flex min-h-10 items-center gap-2">
            <input name="employee" value={employee.id} type="checkbox" checked={selection.audience_employees.includes(employee.id)}
              onChange={event => setSelection({ ...selection, audience_employees: toggle(selection.audience_employees, employee.id, event.target.checked) })} />
            <span className="min-w-0 break-words">{employee.name}
              {!employee.has_login && <small className="ml-2 text-pbk-muted">No connected staff login</small>}
            </span>
          </label>)}
          {unavailableEmployees.map(id => <label key={id} className="flex min-h-10 items-center gap-2 text-pbk-muted">
            <input name="employee" value={id} type="checkbox" checked
              onChange={() => setSelection({ ...selection, audience_employees: toggle(selection.audience_employees, id, false) })} />
            Unavailable employee from this draft
          </label>)}
          {!audience.length && !unavailableEmployees.length && <p className="text-pbk-muted">No employees available.</p>}
        </div>
      </fieldset>}
    </div>
    <section aria-label="Recipient summary" className="space-y-2 rounded-lg bg-pbk-background p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div aria-live="polite">
          <h3 className="font-semibold">{recipients.length} unique {recipients.length === 1 ? "recipient" : "recipients"}</h3>
          <p className="text-pbk-muted">{emailCount} eligible for email notifications</p>
        </div>
        <button type="button" className={`${secondaryClass} min-h-10 items-center`} disabled={!canClear}
          onClick={() => setSelection(selectRecipientMode(mode === "all" ? "individual" : mode))}>Clear All</button>
      </div>
      {recipients.length > 0 && <ul aria-label="Selected employees" className="max-h-40 list-inside list-disc space-y-1 overflow-y-auto break-words">
        {recipients.map(employee => <li key={employee.id}>{employee.name}
          <span className="text-pbk-muted"> · {staffFacilities.filter(f => employee.facilities.includes(f.code)).map(f => f.label).join(" / ")}
          {!employee.has_login && " · No connected login"}{!employee.email_opted_in && " · Email off"}</span></li>)}
      </ul>}
    </section>
    {acknowledgment && <AcknowledgmentSelector recipients={recipients} options={acknowledgment}
      defaultMode={requireByDefault || mode === "all" ? "all" : "none"} />}
  </fieldset>;
}
