import type { StaffSidebarProfile as Profile } from "@/lib/data/staff-sidebar-profile";

export function StaffSidebarProfile({ profile }: { profile: Profile }) {
  return (
    <section aria-label="Signed-in employee" className="flex items-start gap-2.5 rounded-xl border border-pbk-line bg-pbk-panel p-2.5">
      <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-pbk-gold text-sm font-bold text-pbk-ink">
        {profile.initials}
      </span>
      <div className="min-w-0 text-xs leading-snug text-pbk-muted">
        <p className="break-words text-sm font-bold text-white">{profile.name}</p>
        <p className="mt-0.5 break-words">{profile.position ?? "No position assigned"}</p>
        <p className="mt-0.5">{profile.facilities.join(" · ") || "No facility assigned"}</p>
      </div>
    </section>
  );
}
