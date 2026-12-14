"use client";

import { StaffPositionSelect } from "@/components/admin/StaffPositionSelect";
import { startTransition, useActionState, useState } from "react";
import { filterStaffDirectory, type StaffDirectoryEntry } from "@/lib/data/staff-directory";
import { staffFacilities, type StaffFacility } from "@/lib/data/staff-facilities";
import type { StaffActionResult } from "@/lib/data/staff-lifecycle";
import { assignedStaffRoles, type StaffRoleProfile } from "@/lib/data/staff-module-access";
import { editStaffMember } from "./edit-staff-action";

const dateTime = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles",
});
function formatDate(value: string | null) {
  const stamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(stamp) ? dateTime.format(stamp) + " PT" : "Unavailable";
}

const statusClass: Record<StaffDirectoryEntry["status"], string> = {
  Active: "bg-green-950 text-green-200",
  Invited: "bg-blue-950 text-blue-200",
  Unconfirmed: "bg-amber-950 text-amber-200",
  Suspended: "bg-red-950 text-red-200",
  "Account unavailable": "bg-pbk-background text-pbk-muted",
};

const input = "min-h-11 w-full rounded-lg border border-pbk-line bg-pbk-background px-3 text-white";

function StaffEditForm({ employee, profile, facilities, onClose, onSaved }: {
  employee: StaffDirectoryEntry; profile?: StaffRoleProfile; facilities?: StaffFacility[]; onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [initial] = useState({ employee, profile, facilities });
  const [result, submit, pending] = useActionState(async (previous: StaffActionResult, data: FormData) => {
    const saved = await editStaffMember(previous, data);
    if (saved.message) onSaved(saved.message);
    return saved;
  }, {});
  const isOwner = initial.employee.role === "Owner / Super Admin";
  return <form action={submit} onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }} className="mt-4 space-y-4 border-t border-pbk-line pt-4">
    <fieldset disabled={pending} className="grid gap-3 text-sm sm:grid-cols-2">
      <legend className="sr-only">Edit staff details</legend>
      <input type="hidden" name="target" value={employee.id} />
      <label className="grid gap-1 font-semibold">First name
        <input name="first_name" autoComplete="off" className={input} defaultValue={initial.employee.firstName} maxLength={150} required />
      </label>
      <label className="grid gap-1 font-semibold">Last name
        <input name="last_name" autoComplete="off" className={input} defaultValue={initial.employee.lastName} maxLength={150} />
      </label>
      <label className="grid gap-1 font-semibold sm:col-span-2">Job position
        <StaffPositionSelect name="job_position" className={input} position={initial.employee.position} />
      </label>
      {isOwner ? <p className="text-pbk-muted sm:col-span-2">Owner role and facility access are protected.</p> : <>
        <input type="hidden" name="revision" value={initial.profile?.revision ?? ""} />
        <label className="grid gap-1 font-semibold">System role
          <select name="role" className={input} defaultValue={initial.profile?.role ?? ""}>
            {!initial.profile?.role && <option value="">Keep existing access</option>}
            {assignedStaffRoles.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        {initial.facilities && <fieldset>
          <legend className="mb-2 font-semibold">Facility access</legend>
          <input type="hidden" name="edit_facilities" value="1" />
          {initial.facilities.map(code => <input type="hidden" name="previous_facility" value={code} key={code} />)}
          <div className="flex flex-wrap gap-4">
            {staffFacilities.map(({ code, label }) => <label key={code} className="flex items-center gap-2">
              <input type="checkbox" name="facility" value={code} defaultChecked={initial.facilities?.includes(code)} />{label}
            </label>)}
          </div>
        </fieldset>}
        {employee.role === "Front Desk" && <p className="text-pbk-muted sm:col-span-2">This account’s existing front desk restrictions still apply.</p>}
      </>}
    </fieldset>
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={pending} className="rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink disabled:opacity-50">
        {pending ? "Saving…" : "Save Staff Member"}
      </button>
      <button type="button" disabled={pending} onClick={onClose} className="rounded-lg border border-pbk-line px-4 py-2 text-sm font-semibold">
        Close
      </button>
    </div>
    {result.error && <p className="text-sm text-red-300" role="alert">{result.error}</p>}
  </form>;
}

export function StaffDirectory({ entries, roleLabels, profiles, facilityAssignments, canEdit }: {
  entries: StaffDirectoryEntry[]; roleLabels?: Record<string, string>; profiles: StaffRoleProfile[];
  facilityAssignments?: Record<string, StaffFacility[]>; canEdit: boolean;
}) {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ id: string; message: string } | null>(null);
  const profileById = new Map(profiles.map(profile => [profile.user_id, profile]));
  const visible = filterStaffDirectory(entries, search);
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <section aria-labelledby="staff-directory" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="staff-directory" className="text-xl font-bold">Staff Directory</h2>
            <p role="status" className="mt-1 text-sm text-pbk-muted">{visible.length} of {entries.length} staff accounts</p>
          </div>
          <label className="grid w-full max-w-sm gap-1 text-sm font-semibold">
            Search staff by name or email
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
              className="min-h-11 w-full rounded-lg border border-pbk-line bg-pbk-background px-3 text-white focus-visible:outline-2 focus-visible:outline-pbk-gold" />
          </label>
        </div>
        {visible.length ? (
          <ul className="grid gap-4 lg:grid-cols-2">
            {visible.map((employee) => (
              <li key={employee.id} className="rounded-2xl border border-pbk-line bg-pbk-panel p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold">{employee.name || employee.email || "Staff account"}</h3>
                    {employee.position && <p className="text-sm font-semibold">{employee.position}</p>}
                    <p className="break-all text-sm text-pbk-muted">{employee.email || "Email unavailable"}</p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusClass[employee.status]}`}>{employee.status}</span>
                </div>
                <dl className="mt-4 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
                  <div><dt className="text-pbk-muted">Role</dt><dd className="mt-1 font-semibold">{roleLabels && employee.role !== "Owner / Super Admin" ? roleLabels[employee.id] ?? "Unassigned" : employee.role}</dd></div>
                  <div><dt className="text-pbk-muted">Facility access</dt><dd className="mt-1">{employee.facilityAccess}</dd></div>
                  <div><dt className="text-pbk-muted">Account created</dt><dd className="mt-1">{formatDate(employee.createdAt)}</dd></div>
                  <div><dt className="text-pbk-muted">Last sign-in</dt><dd className="mt-1">{formatDate(employee.lastSignInAt)}</dd></div>
                  <div className="sm:col-span-2">
                    <dt className="text-pbk-muted">{roleLabels ? "Existing grants" : "Current permissions"}</dt>
                    <dd className="mt-1">{employee.permissions.join(" · ")}</dd>
                  </div>
                </dl>
                {canEdit && <>
                  <button type="button" aria-expanded={editing === employee.id}
                    disabled={employee.status === "Account unavailable" || !employee.email}
                    onClick={() => {
                      setSaved(null);
                      setEditing(editing === employee.id ? null : employee.id);
                    }}
                    className="mt-4 rounded-lg border border-pbk-line px-4 py-2 text-sm font-semibold hover:bg-pbk-sidebar disabled:opacity-50">
                    Edit Staff Member
                  </button>
                  {editing === employee.id && <StaffEditForm employee={employee} profile={profileById.get(employee.id)}
                    facilities={facilityAssignments && (facilityAssignments[employee.id] ?? [])} onClose={() => setEditing(null)}
                    onSaved={message => {
                      setSaved({ id: employee.id, message });
                      setEditing(current => current === employee.id ? null : current);
                    }} />}
                  {saved?.id === employee.id && <p className="mt-2 text-sm text-emerald-300" role="status">{saved.message}</p>}
                </>}
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl border border-pbk-line bg-pbk-panel p-4 text-pbk-muted">No staff accounts match.</p>}
      </section>
    </div>
  );
}
