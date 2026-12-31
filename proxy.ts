import { createServerClient } from "@supabase/ssr";
import { communicationsPath } from "@/lib/data/staff-communications";
import { staffUnreadPath } from "@/lib/data/staff-messaging";
import { isCircuitTvPath } from "@/lib/data/tv-assignment";
import { isPoulsboOperations, scheduleFacility } from "@/lib/data/staff-facilities";
import { NextResponse, type NextRequest } from "next/server";
import { isFrontDesk, isFrontDeskApi, isFrontDeskWorkspace } from "@/lib/data/operations-role";
import { isStaffSandboxModuleProbe, isStaffSandboxPath, staffLifecycleEnabled, staffSandboxEnabled } from "@/lib/data/staff-lifecycle";
import {
  isClubRatingWorkspace, isPoulsboRatingStaff, poulsboRatingEnabled,
  ratingClubCookie, ratingClubCookieOptions,
} from "@/lib/data/club-rating-workspace";
import { canUseFacilityWorkspace, isTournamentWorkspace, staffFacilitiesEnabled } from "@/lib/data/staff-facilities";
import { canUseStaffRoute, type StaffAccessContext } from "@/lib/data/staff-access-context";
import { isPublicOrWorkerApi, isStaffAccessUtility, isStaffWorkspace, staffRouteRule } from "@/lib/data/staff-route-access";
import {
  OPERATIONS_HUB_ORIGIN, staffLoginLocation, staffLoginRedirectPath, staffLocationLoginPath,
} from "@/lib/data/staff-login";

const analyticsBase = process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_BASEPATH;

function getAnalyticsPaths() {
  try {
    const analytics = JSON.parse(process.env.NEXT_PUBLIC_VERCEL_OBSERVABILITY_CLIENT_CONFIG ?? "{}").analytics;
    const base = analytics?.endpoint;
    const paths = [
      analytics?.scriptSrc, analytics?.viewEndpoint, analytics?.eventEndpoint, analytics?.sessionEndpoint,
      ...(typeof base === "string" ? ["view", "event", "session"].map((route) => base + "/" + route) : []),
    ];
    return new Set(paths.filter((path): path is string =>
      typeof path === "string" && /^\/(?!\/)[^?#]+\/(?:script\.js|view|event|session)$/.test(path)));
  } catch {
    return new Set<string>();
  }
}

const analyticsPaths = getAnalyticsPaths();

function isAnalyticsRequest(pathname: string) {
  if (isStaffWorkspace(pathname) || pathname.startsWith("/api/")) return false;
  return pathname.startsWith("/_vercel/insights/") ||
    (analyticsBase && pathname.startsWith(analyticsBase.replace(/\/$/, "") + "/insights/")) ||
    analyticsPaths.has(pathname);
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const training = pathname === "/admin/training" || pathname === "/api/training";
  const personalCommunications = pathname === communicationsPath || (pathname === staffUnreadPath && request.method === "GET");
  if (isAnalyticsRequest(pathname)) return NextResponse.next();

  const sandbox = staffSandboxEnabled();
  const enforceModules = staffLifecycleEnabled();
  const enforceFacilities = enforceModules && staffFacilitiesEnabled();
  const enablePoulsboRating = enforceFacilities && poulsboRatingEnabled();
  if (isCircuitTvPath(pathname)) return NextResponse.next();
  const loginLocation = pathname === "/login"
    ? staffLoginLocation(request.nextUrl.searchParams.get("location"))?.code
    : undefined;
  if (loginLocation && request.nextUrl.hostname === "pbknw.com") {
    return NextResponse.redirect(new URL(staffLocationLoginPath(loginLocation), OPERATIONS_HUB_ORIGIN));
  }
  if (sandbox && ["/pbk-logo.png", "/zz2-leagues-qr.png", "/file.svg", "/globe.svg", "/next.svg", "/vercel.svg", "/window.svg"].includes(pathname)) {
    return NextResponse.next();
  }
  if (!sandbox && !isStaffWorkspace(pathname) && !pathname.startsWith("/api/") &&
      /\.(?:svg|png|jpg|jpeg|gif|webp)$/.test(pathname)) return NextResponse.next();

  let response = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },

        setAll(cookiesToSet) {
          cookiesToSet.forEach(
            ({ name, value }) => {
              request.cookies.set(name, value);
            },
          );

          response = NextResponse.next({
            request,
          });

          cookiesToSet.forEach(
            ({ name, value, options }) => {
              response.cookies.set(
                name,
                value,
                options,
              );
            },
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const legacyProtectedRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/walking") ||
    pathname.startsWith("/setup") ||
    pathname === "/leagues";

  const protectedRoute = legacyProtectedRoute || (enforceModules && isStaffWorkspace(pathname));
  const apiRoute = pathname.startsWith("/api/");
  const staffApi = apiRoute && !isPublicOrWorkerApi(pathname, request.method);
  const probe = sandbox && isStaffSandboxModuleProbe(pathname);
  const utility = isStaffAccessUtility(pathname, request.method);
  const hub = pathname === "/" && request.nextUrl.hostname !== "pbknw.com";
  const unavailable = new URL("/staff-access-unavailable", request.url);
  if (loginLocation) unavailable.searchParams.set("location", loginLocation);

  if (enforceModules && hub && !user) return NextResponse.redirect(new URL("/login", request.url));

  if (enforceModules && (protectedRoute || staffApi || (user && (hub || pathname === "/login" || pathname === "/staff-access-check")))) {
    const deny = (status: number) => {
      const result = apiRoute
        ? NextResponse.json({ error: status === 401 ? "Sign in to continue." : "Access to this staff tool is restricted." }, { status })
        : NextResponse.redirect(unavailable);
      result.headers.set("Cache-Control", "private, no-store");
      response.cookies.getAll().forEach((cookie) => result.cookies.set(cookie));
      return result;
    };

    if (!user && staffApi) return deny(401);
    if (user) {
      const { data, error } = await supabase.rpc("current_staff_access_context");
      const context = data as StaffAccessContext | null;
      if (error || !context) return deny(403);
      if (context.suspended || (hub && !context.staff)) return deny(403);
      if ((personalCommunications || training) && !context.staff) return deny(403);
      if (loginLocation) {
        if (!context.staff || (enforceFacilities && !context.owner && !context.facilities?.includes(loginLocation))) {
          return deny(403);
        }
        if (loginLocation === "poulsbo" && !enforceFacilities) return deny(403);
        const destination = "/";
        const next = NextResponse.redirect(new URL(destination, request.url));
        next.headers.set("Cache-Control", "private, no-store");
        response.cookies.getAll().forEach((cookie) => next.cookies.set(cookie));
        if (enforceFacilities) next.cookies.set(ratingClubCookie, loginLocation, ratingClubCookieOptions);
        return next;
      }
      const isLanding = hub || pathname === "/login" || pathname === "/staff-access-check";
      const ratingOnly = enablePoulsboRating && isPoulsboRatingStaff(context);
      const ratingPath = isClubRatingWorkspace(pathname);
      const sessionRead = pathname === "/api/staff-management/session" && utility;
      const poulsboOperations = isPoulsboOperations(pathname) ||
        (pathname === "/api/facility-schedule" && scheduleFacility(request.nextUrl.searchParams) === "poulsbo");
      if (poulsboOperations && (!enforceFacilities || !context.staff ||
          (!context.owner && !context.facilities?.includes("poulsbo")))) return deny(403);
      if (ratingOnly && !poulsboOperations && !personalCommunications && !training && !ratingPath && !sessionRead && !hub) {
        if (pathname === "/login" || (protectedRoute && !apiRoute && request.method === "GET")) {
          const next = NextResponse.redirect(new URL("/", request.url));
          response.cookies.getAll().forEach((cookie) => next.cookies.set(cookie));
          return next;
        }
        return deny(403);
      }
      const isAdministration = pathname === "/admin/programs/administration" || pathname === "/admin/staff-management";
      if (!isLanding && !canUseStaffRoute(context, staffRouteRule(pathname, request.method)) &&
          !(context.staff && (probe || utility || isAdministration || personalCommunications || training))) return deny(403);
      if (enforceFacilities && !isLanding && !probe && !isAdministration && !personalCommunications && !training &&
          pathname !== "/api/staff-management/session" && pathname !== "/api/staff-management/access" &&
          !poulsboOperations && !(ratingOnly && ratingPath) && !canUseFacilityWorkspace(context, pathname)) return deny(403);
    }
  }

  if (sandbox && pathname === "/api/club-rating/email/process") {
    return new NextResponse(null, { status: 404 });
  }

  if (sandbox && !personalCommunications && !isStaffSandboxPath(pathname, request.method) &&
      !(enablePoulsboRating && isClubRatingWorkspace(pathname) && pathname !== "/api/club-rating/email/process") &&
      !(enforceFacilities && isTournamentWorkspace(pathname)) && !(protectedRoute && !user)) {
    return new NextResponse("This route is unavailable in the staff sandbox.", { status: 404 });
  }

  if (protectedRoute && !user) {
    const loginUrl =
      request.nextUrl.clone();

    loginUrl.pathname = "/login";

    loginUrl.searchParams.set(
      "next",
      pathname + request.nextUrl.search,
    );

    return NextResponse.redirect(
      loginUrl,
    );
  }

  if (isFrontDesk(user) && !personalCommunications && !training && !probe && !(enforceModules && utility)) {
    if (pathname.startsWith("/api/") && !isFrontDeskApi(pathname, request.method)) {
      return NextResponse.json({ error: "This tool is outside your league workspace." }, { status: 403 });
    }
    if (protectedRoute && !isFrontDeskWorkspace(pathname)) {
      return NextResponse.redirect(new URL("/leagues", request.url));
    }
  }

  if (pathname === "/login") {
    const nextPath = staffLoginRedirectPath(request.nextUrl.searchParams.get("next"));

    // The public PBKNW homepage is the access chooser. Sign in on the staff domain for the hub.
    if (request.nextUrl.hostname === "pbknw.com" && new URL(nextPath, OPERATIONS_HUB_ORIGIN).pathname === "/") {
      const staffLogin = new URL("/login", OPERATIONS_HUB_ORIGIN);
      if (nextPath !== "/") staffLogin.searchParams.set("next", nextPath);
      return NextResponse.redirect(staffLogin);
    }

    if (user) {
      const destination = loginLocation === "poulsbo" ? unavailable : new URL(nextPath, request.url);
      const redirect = NextResponse.redirect(destination);
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
