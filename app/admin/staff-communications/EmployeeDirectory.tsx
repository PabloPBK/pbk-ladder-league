"use client";

import { StaffPositionSelect } from "@/components/admin/StaffPositionSelect";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { staffFacilities } from "@/lib/data/staff-facilities";
import type { CommunicationEmployee, EmployeeAccountOption, EmployeeAccountReview, EmployeeActionResult } from "@/lib/data/staff-communications";
import { addEmployee, connectEmployeeAccount, editEmployee, setEmployeeActive } from "./employee-actions";

const field = "min-h-11 w-full rounded-lg border border-pbk-line bg-pbk-background px-3 text-white";
const button = "inline-flex min-h-10 items-center rounded-lg border border-pbk-line px-3 py-2 text-sm font-semibold hover:bg-pbk-sidebar disabled:opacity-50";
const primary = "rounded-lg bg-pbk-gold px-4 py-2 text-sm font-bold text-pbk-ink disabled:opacity-50";
type Action = (state: EmployeeActionResult, form: FormData) => Promise<EmployeeActionResult>;

function EmployeeForm({ action, label, children, resetOnSuccess = false, disabled = false }: {
  action: Action; label: string; children: ReactNode; resetOnSuccess?: boolean; disabled?: boolean;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (resetOnSuccess && state.message) form.current?.reset();
  }, [state, resetOnSuccess]);

  return <form ref={form} action={submit} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }} className="space-y-3">
    <fieldset disabled={pending} className="space-y-3">{children}</fieldset>
    <button className={primary} type="submit" disabled={pending || disabled}>{pending ? "Saving…" : label}</button>
    {state.message && <p role="status" className="text-sm text-emerald-300">{state.message}</p>}
    {state.error && <p role="alert" className="text-sm text-red-300">{state.error}</p>}
  </form>;
}

function EmployeeFields({ employee }: { employee?: CommunicationEmployee }) {
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm font-semibold">Full name
        <input name="display_name" className={field} maxLength={150} required defaultValue={employee?.display_name} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Preferred communication email
        <input name="preferred_email" type="email" className={field} maxLength={254} required defaultValue={employee?.preferred_email} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Secondary email
        <input name="secondary_email" type="email" className={field} maxLength={254} defaultValue={employee?.secondary_email ?? ""} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Position
        <StaffPositionSelect name="position" className={field} position={employee?.position} />
      </label>
    </div>
    <fieldset className="flex flex-wrap gap-4">
      <legend className="mb-2 text-sm font-semibold">Facilities</legend>
      {staffFacilities.map(({ code, label }) => <label key={code} className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="facilities" value={code} defaultChecked={employee?.facilities.includes(code)} />{label}
      </label>)}
    </fieldset>
    <div className="flex flex-wrap gap-4">
      <label className="flex items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={employee?.active ?? true} />Active employee</label>
      <label className="flex items-center gap-2 text-sm"><input name="email_notifications" type="checkbox"
        defaultChecked={employee?.email_notifications ?? false} />Email notifications enabled</label>
    </div>
  </>;
}

function AccountSelect({ accounts, required = false }: { accounts: EmployeeAccountOption[]; required?: boolean }) {
  return <label className="grid gap-1 text-sm font-semibold">Existing staff login
    <select name="staff_user_id" required={required} className={field} defaultValue="">
      <option value="">{required ? "Choose a staff login" : "No connected login"}</option>
      {accounts.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select>
  </label>;
}

export function EmployeeDirectory({ records, accounts, accountsUnavailable, invitationsEnabled, pendingInvitations, profileReviews }: {
  records: CommunicationEmployee[]; accounts: EmployeeAccountOption[];
  accountsUnavailable: boolean; invitationsEnabled: boolean;
  pendingInvitations: EmployeeAccountOption[]; profileReviews: EmployeeAccountReview[];
}) {
  const [query, setQuery] = useState("");
  const [facility, setFacility] = useState("");
  const [status, setStatus] = useState("all");
  const [panel, setPanel] = useState<{ kind: "add" } | { kind: "edit" | "connect"; id: string } | null>(null);
  const linkedIds = new Set(records.map(employee => employee.staff_user_id));
  const available = accounts.filter(account => !linkedIds.has(account.id));
  const accountById = new Map(accounts.map(account => [account.id, account.label]));
  const search = query.trim().toLowerCase();
  const visible = records.filter(employee =>
    (employee.display_name.toLowerCase().includes(search) || employee.preferred_email.toLowerCase().includes(search) || employee.secondary_email?.toLowerCase().includes(search)) &&
    (!facility || employee.facilities.some(code => code === facility)) &&
    (status === "all" || employee.active === (status === "active")));

  return <section aria-labelledby="employee-directory" className="rounded-2xl border border-pbk-line bg-pbk-panel p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="employee-directory" className="text-xl font-bold">Employee Directory</h2>
      <div className="flex flex-wrap gap-2">
        {invitationsEnabled && <Link href="/admin/staff-management#account-actions" className={button}>Invite Staff Account</Link>}
        <button type="button" className={primary} aria-expanded={panel?.kind === "add"} onClick={() =>
          setPanel(panel?.kind === "add" ? null : { kind: "add" })}>Add Employee</button>
      </div>
    </div>
    {accountsUnavailable && <p role="status" className="mt-3 text-sm text-amber-200">Existing staff logins are temporarily unavailable. Employee details can still be saved.</p>}
    {!accountsUnavailable && <div className="mt-4 grid gap-3 md:grid-cols-2">
      <section aria-labelledby="pending-staff-invitations" className="rounded-xl border border-pbk-line p-4">
        <h3 id="pending-staff-invitations" className="font-semibold">Pending Staff Invitations</h3>
        {pendingInvitations.length ? <ul className="mt-2 space-y-1 text-sm text-pbk-muted">
          {pendingInvitations.map(account => <li className="break-words" key={account.id}>{account.label}</li>)}
        </ul> : <p className="mt-2 text-sm text-pbk-muted">No invitations awaiting acceptance.</p>}
      </section>
      <section aria-labelledby="staff-profile-review" className="rounded-xl border border-pbk-line p-4">
        <h3 id="staff-profile-review" className="font-semibold">Staff Profiles Needing Review</h3>
        {profileReviews.length ? <>
          <ul className="mt-2 space-y-2 text-sm">
            {profileReviews.map(account => <li className="break-words" key={account.id}>
              <p>{account.label}</p><p className="text-pbk-muted">{account.review.join(" · ")}</p>
            </li>)}
          </ul>
          <Link className="mt-3 inline-flex text-sm font-semibold text-pbk-blue-light hover:underline" href="/admin/staff-management">
            Open Staff &amp; Access Management
          </Link>
        </> : <p className="mt-2 text-sm text-pbk-muted">No staff profiles need review.</p>}
      </section>
    </div>}
    {!invitationsEnabled && <p className="mt-3 text-sm text-pbk-muted">Staff invitations are unavailable.</p>}
    {panel?.kind === "add" && <div className="mt-4 rounded-xl border border-pbk-line p-4">
      <h3 className="mb-3 font-semibold">New employee</h3>
      <EmployeeForm action={addEmployee} label="Save Employee" resetOnSuccess>
        <EmployeeFields />
        {!accountsUnavailable && <AccountSelect accounts={available} />}
      </EmployeeForm>
    </div>}

    <div className="my-4 grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-semibold">Search by name or email
        <input type="search" className={field} value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Facility
        <select className={field} value={facility} onChange={event => setFacility(event.target.value)}>
          <option value="">All facilities</option>
          {staffFacilities.map(({ code, label }) => <option key={code} value={code}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">Status
        <select className={field} value={status} onChange={event => setStatus(event.target.value)}>
          <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
        </select>
      </label>
    </div>

    {!visible.length && <p className="py-4 text-sm text-pbk-muted">{records.length ? "No employees match your filters." : "No employees have been added yet."}</p>}
    <ul className="space-y-3">
      {visible.map(employee => <li key={employee.id} className="space-y-3 rounded-xl border border-pbk-line p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">{employee.display_name}</h3>
          <span className={employee.active ? "text-sm text-emerald-300" : "text-sm text-pbk-muted"}>{employee.active ? "Active" : "Inactive"}</span>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-pbk-muted">Position</dt><dd>{employee.position || "—"}</dd></div>
          <div><dt className="text-pbk-muted">Facilities</dt><dd>{staffFacilities.filter(({ code }) => employee.facilities.includes(code)).map(({ label }) => label).join(", ")}</dd></div>
          <div><dt className="text-pbk-muted">Preferred email</dt><dd className="break-all">{employee.preferred_email}</dd></div>
          {employee.secondary_email && <div><dt className="text-pbk-muted">Secondary email</dt><dd className="break-all">{employee.secondary_email}</dd></div>}
          <div><dt className="text-pbk-muted">Staff login</dt><dd className="break-words">{employee.staff_user_id
            ? "Connected" + (accountById.has(employee.staff_user_id) ? " · " + accountById.get(employee.staff_user_id) : "")
            : "No connected login"}</dd></div>
          <div><dt className="text-pbk-muted">Email notifications</dt><dd>{employee.email_notifications ? "Enabled" : "Disabled"}</dd></div>
        </dl>
        <div className="flex flex-wrap items-start gap-2">
          <button className={button} type="button" aria-expanded={panel?.kind === "edit" && panel.id === employee.id}
            onClick={() => setPanel(panel?.kind === "edit" && panel.id === employee.id ? null : { kind: "edit", id: employee.id })}>Edit Employee</button>
          <button className={button} type="button" disabled={accountsUnavailable} aria-expanded={panel?.kind === "connect" && panel.id === employee.id}
            onClick={() => setPanel(panel?.kind === "connect" && panel.id === employee.id ? null : { kind: "connect", id: employee.id })}>
            {employee.staff_user_id ? "Change Connected Staff Account" : "Connect Existing Staff Account"}</button>
          <EmployeeForm action={setEmployeeActive} label={employee.active ? "Deactivate" : "Activate"}>
            <input type="hidden" name="id" value={employee.id} />
            <input type="hidden" name="active" value={String(!employee.active)} />
          </EmployeeForm>
        </div>
        {panel && "id" in panel && panel.id === employee.id && <div className="rounded-lg bg-pbk-sidebar p-4">
          {panel.kind === "edit" ? <EmployeeForm key={"edit-" + employee.id} action={editEmployee} label="Save Changes">
            <input type="hidden" name="id" value={employee.id} /><EmployeeFields employee={employee} />
          </EmployeeForm> : <EmployeeForm key={"connect-" + employee.id} action={connectEmployeeAccount} label="Connect Account" disabled={!available.length}>
            <input type="hidden" name="id" value={employee.id} />
            <input type="hidden" name="current_staff_user_id" value={employee.staff_user_id ?? ""} />
            {available.length ? <AccountSelect accounts={available} required />
              : <p className="text-sm text-pbk-muted">No unconnected staff logins are available.</p>}
          </EmployeeForm>}
        </div>}
      </li>)}
    </ul>
  </section>;
}
