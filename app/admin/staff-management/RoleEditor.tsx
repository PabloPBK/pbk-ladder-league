"use client";

import { useActionState, useState } from "react";
import {
  assignedStaffRoles, isAssignedStaffRole, staffModules, staffPermissionLevels,
  type StaffRoleProfile, type StaffRoleTemplate,
} from "@/lib/data/staff-module-access";
import type { StaffDirectoryEntry } from "@/lib/data/staff-directory";
import type { StaffFacility } from "@/lib/data/staff-facilities";
import { FacilityAssignmentForm } from "./FacilityAssignmentForm";
import { saveStaffModulePermissions } from "./permission-actions";

const selectClass = "min-h-11 w-full rounded-lg border border-pbk-line bg-pbk-background px-3 text-white";

function EmployeePermissions({ entry, profile, templates }: {
  entry: StaffDirectoryEntry; profile?: StaffRoleProfile; templates: StaffRoleTemplate[];
}) {
  const [role, setRole] = useState(profile?.role ?? "");
  const [state, save, pending] = useActionState(saveStaffModulePermissions, {});
  const defaults = templates.find((template) => template.role === role)?.defaults;

  return (
    <form action={save} className="mt-4 space-y-4">
      <input type="hidden" name="target" value={entry.id} />
      <input type="hidden" name="revision" value={profile?.revision ?? ""} />
      <label className="grid max-w-sm gap-1 text-sm font-semibold">
        Assigned role
        <select name="role" className={selectClass} value={role}
          onChange={(event) => setRole(isAssignedStaffRole(event.target.value) ? event.target.value : "")}
          required disabled={pending}>
          <option value="" disabled>Choose a role</option>
          {assignedStaffRoles.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {entry.role === "Front Desk Staff" && (
        <p className="text-sm text-pbk-muted">This account also has the legacy league-only restriction.</p>
      )}
      {defaults && (
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="mb-2 text-sm font-semibold">Module permissions</legend>
          {staffModules.map(({ id, label }) => (
            <label key={id} className="grid gap-1 text-sm font-semibold">
              {label}
              <select name={id} className={selectClass} defaultValue={profile?.overrides[id] ?? ""}>
                <option value="">Role default · {staffPermissionLevels.find(({ id: level }) => level === defaults[id])?.label}</option>
                {staffPermissionLevels.filter(({ id: level }) => id !== "communications" || level === "none" || level === "manage")
                  .map(({ id: level, label }) => <option key={level} value={level}>{label}</option>)}
              </select>
              {id === "communications" && <span className="font-normal text-pbk-muted">
                Manage lets this staff member compose and send messages.
              </span>}
            </label>
          ))}
        </fieldset>
      )}
      <button type="submit" disabled={pending || !defaults} className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink disabled:opacity-50">
        {pending ? "Saving…" : "Save Permissions"}
      </button>
      {state.error && <p role="alert" className="text-sm text-red-200">{state.error}</p>}
      {state.message && <p role="status" className="text-sm text-green-200">{state.message}</p>}
    </form>
  );
}

export function RoleEditor({ entries, profiles, templates, facilityAssignments, poulsboRating }: {
  entries: StaffDirectoryEntry[]; profiles: StaffRoleProfile[]; templates: StaffRoleTemplate[];
  facilityAssignments?: Record<string, StaffFacility[]>;
  poulsboRating?: boolean;
}) {
  const [target, setTarget] = useState("");
  const eligible = entries.filter((entry) => entry.role !== "Owner / Super Admin" && entry.status !== "Account unavailable");
  const selected = eligible.find(({ id }) => id === target);
  return (
    <section className="rounded-2xl border border-pbk-line bg-pbk-panel p-5" aria-labelledby="roles-and-permissions">
      <h2 id="roles-and-permissions" className="text-xl font-bold">Roles &amp; Permissions</h2>
      <p className="mt-2 text-sm text-pbk-muted">Choose a role and override any module level. Staff account management is reserved for the owner.</p>
      <label className="mt-4 grid max-w-lg gap-1 text-sm font-semibold">
        Staff account
        <select className={selectClass} value={target} onChange={(event) => setTarget(event.target.value)}>
          <option value="">Choose a staff account</option>
          {eligible.map(({ id, email, name }) => <option key={id} value={id}>{name && email ? `${name} · ${email}` : name || email}</option>)}
        </select>
      </label>
      {selected && <EmployeePermissions key={`permissions:${target}`} entry={selected}
        profile={profiles.find(({ user_id }) => user_id === target)} templates={templates} />}
      {selected && facilityAssignments && (
        <FacilityAssignmentForm key={`facilities:${target}`} target={target} assigned={facilityAssignments[target] ?? []} poulsboRating={poulsboRating} />
      )}
    </section>
  );
}
