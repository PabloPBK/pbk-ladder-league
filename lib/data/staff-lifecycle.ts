export const staffAccountActions = ["invite", "grant", "reset", "suspend", "reactivate"] as const;
export type StaffAccountAction = typeof staffAccountActions[number];
export type StaffActionResult = { error?: string; message?: string };

export function staffSandboxEnabled() {
  const projectRef = process.env.PBK_STAFF_LIFECYCLE_SANDBOX_REF;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return process.env.VERCEL_ENV === "preview" && projectRef === "ohogcplqxugofigqywku" &&
    url === `https://${projectRef}.supabase.co`;
}

export function staffLifecycleEnabled() {
  return staffSandboxEnabled() || (
    process.env.VERCEL_ENV === "production" &&
    process.env.PBK_STAFF_ACCESS_PRODUCTION_ENABLED === "true" &&
    process.env.NEXT_PUBLIC_SUPABASE_URL === "https://qllhlomelmzucvdevmzp.supabase.co"
  );
}

export function readStaffAction(form: FormData) {
  const action = form.get("action");
  const email = form.get("email");
  if (typeof action !== "string" || !staffAccountActions.includes(action as StaffAccountAction)) return null;
  if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return null;
  return { action: action as StaffAccountAction, email: email.trim().toLowerCase() };
}

export function isStaffSandboxPath(pathname: string, method: string) {
  if (/^\/admin\/circuit-management(?:\/|$)/.test(pathname) || pathname === "/api/public/zz2/milp-standings") return true;
  if (method === "GET" || method === "HEAD") {
    if (/^\/zz2\/tournaments(?:\/[^/]+)?$/.test(pathname) || pathname === "/api/public/zz2/tournaments") return true;
    if (/^\/admin\/(?:programs\/(?:facility|players)|facility-schedule(?:\/colors)?|events|club-rating|pb101|player-directory|revenue|open-play-no-shows)$/.test(pathname)) return true;
    if (/^\/api\/(?:open-play-no-shows\/report|club-rating\/players|facility-schedule\/wristband-palette|facility-wristband-colors|players|league-directory|tournaments|facility-operations\/access|league-revenue\/access)$/.test(pathname)) return true;
  }
  return [
    "/", "/welcome", "/welcome/lynnwood", "/welcome/poulsbo", "/welcome/guest", "/welcome/poulsbo/guest",
    "/login", "/reset-password", "/staff-access-unavailable", "/staff-access-check",
    "/admin/programs/administration", "/admin/staff-management", "/api/staff-management/access", "/api/staff-management/session",
  ].includes(pathname) || isStaffSandboxModuleProbe(pathname);
}

export function isStaffSandboxModuleProbe(pathname: string) {
  return /^\/api\/staff-management\/modules\/[a-z_]+$/.test(pathname);
}
