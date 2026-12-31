import type { StaffModule, StaffPermission } from "@/lib/data/staff-module-access";
import { staffEmailWorkerPath } from "@/lib/data/staff-messaging";

// These programs share an override only when the workbook assigns identical
// role rules across the entire group (the no-show programs and the TV tools).
export type StaffProgram = "create_league" | "partnered_leagues" | "wristband_colors" | "no_show_tools" | "tv_tools";

export type StaffRouteRule = {
  modules: readonly StaffModule[];
  level: Exclude<StaffPermission, "none">;
  program?: StaffProgram;
  alternatives?: readonly StaffRouteRule[];
};

const leagueEvent = /^\/api\/events\/[^/]+/;
const publicReads = [
  /^\/api\/(?:seasons|standings|facility-schedule|tv-player|tv-refresh)$/,
  /^\/api\/league-events\/active$/,
  /^\/api\/events\/[^/]+\/(?:match-center|current-round)$/,
];
const workerRoutes = new Set(["/api/pb101/email/process", "/api/club-rating/email/process", staffEmailWorkerPath]);

export function isStaffRead(method: string) {
  return method === "GET" || method === "HEAD";
}

export function isPublicOrWorkerApi(path: string, method: string) {
  return path.startsWith("/api/public/zz2/") ||
    (isStaffRead(method) && (workerRoutes.has(path) || publicReads.some((rule) => rule.test(path))));
}

export function isStaffWorkspace(path: string) {
  return /^\/(?:admin|leagues|history|walking|setup|players|stats)(?:\/|$)/.test(path);
}

export function isStaffAccessUtility(path: string, method: string) {
  return isStaffRead(method) && (
    path === "/api/staff-management/access" ||
    path === "/api/staff-management/session" ||
    path === "/api/facility-operations/access"
  );
}

export function staffRouteRule(path: string, method: string): StaffRouteRule | null {
  if (path === "/admin/poulsbo-operations") return { modules: ["facility"], level: "view" };
  if (path === "/admin/poulsbo-operations/schedule") return { modules: ["facility"], level: "operate" };
  if (path === "/admin/poulsbo-operations/announcements") return { modules: ["facility"], level: "manage" };
  const read = isStaffRead(method);
  const ordinary = read ? "view" : "operate";
  const management = read ? "view" : "manage";
  if (/^\/api\/pb101\/(?:google\/|email\/test)/.test(path)) {
    return { modules: ["pb101"], level: "manage" };
  }
  if (/^\/admin\/pb101\/emails(?:\/|$)/.test(path)) return { modules: ["pb101"], level: management };
  if (/^\/(?:admin|api)\/pb101(?:\/|$)/.test(path)) return { modules: ["pb101"], level: ordinary };
  if (/^\/(?:admin|api)\/club-rating(?:\/|$)/.test(path)) {
    const sensitive = /^\/api\/club-rating\/(?:send-announcements|test-email)$/.test(path);
    return { modules: ["club_rating"], level: sensitive ? management : ordinary };
  }
  if (/^\/(?:admin|api)\/open-play-no-shows(?:\/|$)/.test(path)) {
    return { modules: ["open_play"], level: path.endsWith("/daily-review") ? management : ordinary, program: "no_show_tools" };
  }
  if (/^\/admin\/circuit-management(?:\/|$)/.test(path)) return { modules: ["publishing"], level: ordinary };
  if (path === "/admin/leagues/new" || path === "/api/leagues/create") {
    return { modules: ["leagues"], level: path === "/admin/leagues/new" ? "view" : management, program: "create_league" };
  }
  if (path === "/admin/tv-manager/rosters" || /^\/api\/roster-(?:events|players|teams|import|logo)$/.test(path)) {
    return { modules: ["leagues"], level: ordinary, program: "partnered_leagues" };
  }
  if (/^\/admin\/tv-manager(?:\/|$)/.test(path) || /^\/api\/tv-/.test(path)) {
    const operator = path === "/api/tv-refresh" || /^\/api\/tv-screens\/[^/]+\/launch$/.test(path);
    return { modules: ["tv"], level: operator ? ordinary : management, program: "tv_tools" };
  }
  if (path === "/admin/gift-certificates") return { modules: ["facility"], level: "operate" };
  if (path === "/admin/facility-schedule/colors" || path === "/api/facility-wristband-colors") {
    return { modules: ["facility"], level: management, program: "wristband_colors" };
  }
  if (path === "/api/facility-schedule/wristband-palette") {
    return { modules: ["facility"], level: "view" };
  }
  if (/^\/admin\/facility-schedule(?:\/|$)/.test(path) ||
      /^\/api\/facility-(?:schedule|branding)$/.test(path)) {
    const settings = path.endsWith("/announcements") || path.endsWith("/branding");
    return { modules: ["facility"], level: settings ? management : ordinary };
  }
  if (/^\/admin\/revenue(?:\/|$)|^\/api\/league-revenue(?:\/|$)|^\/api\/(?:events|seasons)\/[^/]+\/revenue$/.test(path)) {
    return { modules: ["revenue"], level: ordinary };
  }
  if (path === "/admin/events/tournaments/new" || /^\/admin\/events\/tournaments\/[^/]+\/edit$/.test(path)) {
    return { modules: ["publishing"], level: "manage" };
  }
  if (/^\/admin\/events(?:\/|$)|^\/api\/(?:tournaments|tournament-facilities|league-listings)(?:\/|$)/.test(path)) {
    return { modules: ["publishing"], level: management };
  }
  if (path === "/api/players" || path === "/api/players/import") {
    // League Night loads and imports the same player pool as the player directory.
    return { modules: ["leagues", "players"], level: ordinary };
  }
  if (/^\/admin\/(?:players|player-directory|programs\/players)(?:\/|$)|^\/(?:api\/)?players(?:\/|$)/.test(path)) {
    return { modules: ["players"], level: ordinary };
  }
  if (path === "/admin/programs/facility") {
    return {
      modules: ["facility"], level: "view",
      alternatives: [
        { modules: ["facility"], level: "view", program: "wristband_colors" },
        { modules: ["open_play"], level: "view", program: "no_show_tools" },
        { modules: ["tv"], level: "view", program: "tv_tools" },
      ],
    };
  }
  if (/^\/api\/history\/[^/]+\/dupr-export$/.test(path)) return { modules: ["leagues"], level: "operate" };
  if (path === "/api/session-backup") return { modules: ["leagues"], level: "view" };
  if (leagueEvent.test(path) ||
      /^\/api\/(?:dashboard|history|league-directory|league-events|leagues|rounds|seasons|stats)(?:\/|$)/.test(path) ||
      /^\/(?:leagues|history|walking|setup|stats)(?:\/|$)/.test(path) ||
      /^\/admin(?:$|\/(?:scores|leagues)(?:\/|$))/.test(path)) {
    const settings = /\/(?:cancel|prize-money)$/.test(path) ||
      /^\/api\/(?:history|leagues|seasons)(?:\/|$)/.test(path);
    return { modules: ["leagues"], level: settings ? management : ordinary };
  }
  return null;
}
