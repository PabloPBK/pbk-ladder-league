import { notFound, redirect } from "next/navigation";
import { AppLayout } from "@/components/layout/AppLayout";
import { listStaffDirectory } from "@/lib/server/staff-management";
import { staffLifecycleEnabled, staffSandboxEnabled } from "@/lib/data/staff-lifecycle";
import { poulsboRatingEnabled } from "@/lib/data/club-rating-workspace";
import { isStaffFacility, staffFacilities, staffFacilitiesEnabled, type StaffFacility } from "@/lib/data/staff-facilities";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { AccountActions } from "./AccountActions";
import Link from "next/link";
import { assignedStaffRoles, type StaffRoleProfile, type StaffRoleTemplate } from "@/lib/data/staff-module-access";
import { normalizedStaffPosition } from "@/lib/data/staff-positions";
import { splitStaffName } from "@/lib/data/staff-directory";
import { RoleEditor } from "./RoleEditor";
import { StaffDirectory } from "./StaffDirectory";

export const dynamic = "force-dynamic";

export default async function StaffManagementPage({ searchParams }: {
  searchParams: Promise<{ facility?: string }>;
}) {
  const { facility } = await searchParams;
  let entries: Awaited<ReturnType<typeof listStaffDirectory>>;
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
  if (accountActionsEnabled) {
    const linkedProfiles = await supabaseAdmin.from("communication_employees")
      .select("staff_user_id,display_name,position").not("staff_user_id", "is", null);
    if (linkedProfiles.error && linkedProfiles.error.code !== "PGRST205" && linkedProfiles.error.code !== "42P01") {
      throw linkedProfiles.error;
    }
    const linkedById = new Map(linkedProfiles.data?.map(profile => [profile.staff_user_id, profile]));
    entries = entries.map(entry => {
      const linked = linkedById.get(entry.id);
      if (!linked) return entry;
      const [firstName, lastName] = entry.name === linked.display_name
        ? [entry.firstName, entry.lastName] : splitStaffName(linked.display_name);
      return { ...entry, name: linked.display_name, firstName, lastName, position: normalizedStaffPosition(linked.position) };
    });
  }
  const locations = staffFacilitiesEnabled()
    ? await supabaseAdmin.from("staff_facility_assignments").select("user_id,facility_code")
      .overrideTypes<Array<{ user_id: string; facility_code: StaffFacility }>, { merge: false }>()
    : null;
  if (locations?.error) throw locations.error;
  const facilityAssignments = locations ? {} as Record<string, StaffFacility[]> : undefined;
  if (facilityAssignments) {
    for (const assignment of locations?.data ?? []) {
      (facilityAssignments[assignment.user_id] ??= []).push(assignment.facility_code);
    }
    entries = entries.map((entry) => ({
      ...entry,
      facilityAccess: entry.role === "Owner / Super Admin" ? "All facilities"
        : staffFacilities.filter(({ code }) => facilityAssignments[entry.id]?.includes(code))
          .map(({ label }) => label).join(" · ") || "Unassigned",
    }));
  }
  const scope = facilityAssignments && (isStaffFacility(facility) || facility === "unassigned") ? facility : "all";
  const roster = (code: string) => entries.filter(entry => {
    if (code === "all") return true;
    const assigned = facilityAssignments?.[entry.id] ?? [];
    if (entry.role === "Owner / Super Admin") return code !== "unassigned";
    return code === "unassigned" ? !assigned.length : assigned.some(value => value === code);
  });
  const scoped = roster(scope);
  const audit = accountActionsEnabled && scope === "all" ? await supabaseAdmin.from("staff_account_audit")
    .select("id,target_email,action,created_at").order("id", { ascending: false }).limit(20) : null;
  if (audit?.error) throw audit.error;
  const [profileQuery, templateQuery] = accountActionsEnabled ? await Promise.all([
    supabaseAdmin.from("staff_module_profiles").select("user_id,role,overrides,revision").overrideTypes<StaffRoleProfile[], { merge: false }>(),
    supabaseAdmin.from("staff_module_role_templates").select("role,defaults").overrideTypes<StaffRoleTemplate[], { merge: false }>(),
  ]) : [null, null];
  if (profileQuery?.error) throw profileQuery.error;
  if (templateQuery?.error) throw templateQuery.error;
  const profiles = profileQuery?.data ?? [];
  const templates = templateQuery?.data ?? [];
  const roleLabels = Object.fromEntries(profiles.map(({ user_id, role }) => [
    user_id, assignedStaffRoles.find(({ id }) => id === role)?.label ?? "Unassigned",
  ]));

  return (
    <AppLayout title="Staff & Access Management" backLink={{ href: "/", label: "Operations Hub" }}
      description="Review the staff directory and the access already assigned in PBKNW.">
      <div className="mx-auto max-w-7xl space-y-6">
        {facilityAssignments && <section className="space-y-3">
          <nav aria-label="Staff roster" className="flex flex-wrap gap-2">
            {[{code:"all",label:"All staff"}, ...staffFacilities, {code:"unassigned",label:"Unassigned"}].map(({code,label}) =>
              <Link key={code} prefetch={false} href={"/admin/staff-management?facility=" + code}
                aria-current={scope === code ? "page" : undefined}
                className="rounded-lg border border-pbk-line px-4 py-2 font-bold text-white aria-[current=page]:bg-pbk-gold aria-[current=page]:text-pbk-ink">
                {label} · {roster(code).length}
              </Link>)}
          </nav>
          <p className="text-sm text-pbk-muted">Use All staff to add an existing employee to another location or review account activity. Roles and suspensions apply across locations.</p>
        </section>}
        {accountActionsEnabled ? <AccountActions key={scope} facilitiesEnabled={!!facilityAssignments} facility={isStaffFacility(scope) ? scope : undefined} /> : (
          <p role="status" className="rounded-xl border border-pbk-line bg-pbk-panel p-4 text-sm text-pbk-muted">
            Staff account changes are unavailable.
          </p>
        )}
        {accountActionsEnabled && (
          <>
            {staffSandboxEnabled() && (
              <Link href="/staff-access-check" className="text-sm font-semibold text-pbk-blue-light hover:underline">
                Preview module access checks →
              </Link>
            )}
            <RoleEditor key={scope} entries={scoped} profiles={profiles} templates={templates} facilityAssignments={facilityAssignments} poulsboRating={poulsboRatingEnabled()} />
          </>
        )}
        <StaffDirectory key={scope} entries={scoped} roleLabels={accountActionsEnabled ? roleLabels : undefined}
          profiles={profiles} facilityAssignments={facilityAssignments} canEdit={accountActionsEnabled} />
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
