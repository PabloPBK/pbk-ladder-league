"use client";

import { useActionState } from "react";
import { manageStaffAccount } from "./actions";

const field = "min-h-11 rounded-lg border border-pbk-line bg-pbk-background px-3 text-white";

export function AccountActions() {
  const [state, submit, pending] = useActionState(manageStaffAccount, {});
  return (
    <section aria-labelledby="account-actions" className="rounded-2xl border border-pbk-line bg-pbk-panel p-5">
      <h2 id="account-actions" className="text-xl font-bold">Staff Account Actions</h2>
      <form action={submit} className="mt-4 space-y-4">
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Account email
            <input className={field} type="email" name="email" required maxLength={254} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Action
            <select className={field} name="action" defaultValue="" required>
              <option value="" disabled>Select an action</option>
              <option value="invite">Invite staff member</option>
              <option value="grant">Grant staff access</option>
              <option value="reset">Send password reset</option>
              <option value="suspend">Suspend account</option>
              <option value="reactivate">Reactivate account</option>
            </select>
          </label>
        </fieldset>
        <p className="text-sm text-pbk-muted">Inviting or granting access adds the existing standard staff permissions. Suspension preserves the account and its records.</p>
        <button type="submit" disabled={pending} className="rounded-lg bg-pbk-gold px-4 py-2 font-bold text-pbk-ink disabled:opacity-50">
          {pending ? "Working…" : "Apply action"}
        </button>
        {state.error && <p role="alert" className="text-red-200">{state.error}</p>}
        {state.message && <p role="status" className="text-green-200">{state.message}</p>}
      </form>
    </section>
  );
}
