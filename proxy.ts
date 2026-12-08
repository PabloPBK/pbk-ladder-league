import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isFrontDesk, isFrontDeskApi, isFrontDeskWorkspace } from "@/lib/data/operations-role";
import { isStaffSandboxModuleProbe, isStaffSandboxPath, staffLifecycleEnabled } from "@/lib/data/staff-lifecycle";
import { OPERATIONS_HUB_ORIGIN, staffLoginRedirectPath } from "@/lib/data/staff-login";

export async function proxy(request: NextRequest) {
  const sandbox = staffLifecycleEnabled();
  if (sandbox && !isStaffSandboxPath(request.nextUrl.pathname)) {
    return new NextResponse("This route is unavailable in the staff sandbox.", { status: 404 });
  }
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

  const pathname = request.nextUrl.pathname;

  const protectedRoute =
    pathname.startsWith("/admin") ||
    pathname.startsWith("/walking") ||
    pathname.startsWith("/setup") ||
    pathname === "/leagues";

  if (user && sandbox && (protectedRoute || pathname.startsWith("/api/") || pathname === "/login" || pathname === "/")) {
    const { data: suspended, error } = await supabase.rpc("current_staff_account_suspended");
    // A missing account-status check cannot be treated as an active account.
    if (error || suspended !== false) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Staff access is unavailable." }, { status: 403 });
      }
      return NextResponse.redirect(new URL("/staff-access-unavailable", request.url));
    }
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

  if (isFrontDesk(user) && !(sandbox && isStaffSandboxModuleProbe(pathname))) {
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
      const redirect = NextResponse.redirect(new URL(nextPath, request.url));
      response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      return redirect;
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run Proxy on application routes,
     * but skip static files and images.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
