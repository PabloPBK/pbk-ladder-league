import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { listStaffDirectory } from "@/lib/server/staff-management";
import { staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { AccountActions } from "./AccountActions";
import { StaffDirectory } from "./StaffDirectory";

export const dynamic = "force-dynamic";

export default async function StaffManagementPage() {
  let entries;
  try {
    entries = await listStaffDirectory();
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "AUTH_REQUIRED") redirect("/login?next=%2Fadmin%2Fstaff-management");
      if (["STAFF_MANAGEMENT_ACCESS_DENIED", "STAFF_ACCESS_DENIED"].includes(error.message)) notFound();
    }
    throw error;
  }

  const accountActionsEnabled = staffLifecycleEnabled();
  const audit = accountActionsEnabled ? await supabaseAdmin.from("staff_account_audit")
    .select("id,target_email,action,created_at").order("id", { ascending: false }).limit(20) : null;
  if (audit?.error) throw audit.error;

  return (
    <AppLayout title="Staff & Access Management" backLink={{ href: "/", label: "Operations Hub" }}
      description="Review the staff directory and the access already assigned in PBKNW.">
      <div className="mx-auto max-w-7xl space-y-6">
        {accountActionsEnabled ? <AccountActions /> : (
          <p role="status" className="rounded-xl border border-pbk-line bg-pbk-panel p-4 text-sm text-pbk-muted">
            Account changes require the isolated test database.
          </p>
        )}
        <StaffDirectory entries={entries} />
        {audit && (
          <section className="rounded-2xl border border-pbk-line bg-pbk-panel p-5" aria-labelledby="audit">
            <h2 id="audit" className="text-xl font-bold">Recent Account Activity</h2>
            {audit.data.length ? (
              <ul className="mt-3 divide-y divide-pbk-line">
                {audit.data.map((entry) => (
                  <li key={entry.id} className="grid gap-1 py-3 text-sm sm:grid-cols-3">
                    <span className="capitalize">{entry.action.replaceAll("_", " ")}</span>
                    <span className="break-all">{entry.target_email}</span>
                    <time dateTime={entry.created_at} className="text-pbk-muted">
                      {new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" })
                        .format(new Date(entry.created_at))} PT
                    </time>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-3 text-sm text-pbk-muted">No account actions recorded.</p>}
          </section>
        )}
      </div>
    </AppLayout>
  );
}
