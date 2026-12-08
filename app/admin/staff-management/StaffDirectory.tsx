"use client";

import { useState } from "react";
import { filterStaffDirectory, type StaffDirectoryEntry } from "@/lib/data/staff-directory";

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

export function StaffDirectory({ entries, roleLabels }: { entries: StaffDirectoryEntry[]; roleLabels?: Record<string, string> }) {
  const [search, setSearch] = useState("");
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
                    <h3 className="text-lg font-bold">{employee.name || "Name not set"}</h3>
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
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl border border-pbk-line bg-pbk-panel p-4 text-pbk-muted">No staff accounts match.</p>}
      </section>
    </div>
  );
}
