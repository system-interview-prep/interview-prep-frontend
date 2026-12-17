import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

/** Where each internal console opens. */
const ADMIN_HOME = "/admin/dashboard";
const EXPERT_HOME = "/expert/dashboard";

// /admin/login and /expert/login keep the two internal roles at their own portal.
function isAdminLoginRequest(req: NextRequest) {
  return req.nextUrl.pathname === "/admin/login" || req.nextUrl.pathname === "/expert/login";
}

function isAdminProtectedRequest(req: NextRequest) {
  return req.nextUrl.pathname.startsWith("/admin") && !isAdminLoginRequest(req);
}

function isExpertProtectedRequest(req: NextRequest) {
  return req.nextUrl.pathname.startsWith("/expert") && !isAdminLoginRequest(req);
}

function isUserProtectedRequest(req: NextRequest) {
  const p = req.nextUrl.pathname;
  // Allow unauthenticated guests to view the Dashboard demo/preview
  if (p === "/dashboard") return false;
  return (
    p.startsWith("/dashboard") ||
    p.startsWith("/interview") ||
    p.startsWith("/chat") ||
    p.startsWith("/voice") ||
    p.startsWith("/practice") ||
    p.startsWith("/interview-summary") ||
    p.startsWith("/interview-results")
  );
}

function isUserAuthRequest(req: NextRequest) {
  const p = req.nextUrl.pathname;
  return p === "/login" || p === "/signup";
}

/**
 * Pages an internal actor may open outside their own console. /logout has to
 * stay reachable or an admin could never sign out, and the two login doors
 * handle a signed-in session themselves.
 */
function isInternalEscapeHatch(req: NextRequest) {
  const p = req.nextUrl.pathname;
  return p === "/logout" || isAdminLoginRequest(req);
}

/**
 * Routing only, not a security boundary. Both cookies are written by the
 * client (auth.service.ts): `intervia_session` says someone signed in, `role`
 * says which console to send them to — "admin", "expert" or "user". Anyone can
 * forge them and reach a page shell; the data on every page comes from API
 * calls the backend authorizes with the Bearer token, which never travels in a
 * cookie.
 */
export function middleware(req: NextRequest) {
  const role = req.cookies.get("role")?.value?.toLowerCase();
  const isAuthenticated = Boolean(req.cookies.get("intervia_session")?.value);
  const isAdmin = isAuthenticated && role === "admin";
  const isExpert = isAuthenticated && role === "expert";
  // Both internal consoles. Sessions signed in before the "expert" value
  // existed still carry role=admin, so they keep full admin routing.
  const isInternal = isAdmin || isExpert;
  const internalHome = isExpert ? EXPERT_HOME : ADMIN_HOME;
  const isCandidate =
    isAuthenticated &&
    (role === "user" || role === "candidate" || role === "student" || role === "employed");

  const redirectTo = (pathname: string) => {
    const url = req.nextUrl.clone();
    url.pathname = pathname;
    url.search = "";
    return NextResponse.redirect(url);
  };

  // 0. An internal actor never gets the candidate app. Anything outside
  // /admin and /expert bounces back to their own console.
  if (
    isInternal &&
    !isInternalEscapeHatch(req) &&
    !isAdminProtectedRequest(req) &&
    !isExpertProtectedRequest(req)
  ) {
    return redirectTo(internalHome);
  }

  // 1. /admin/login route
  if (isAdminLoginRequest(req)) {
    // Keep each internal role at its own portal after sign-in.
    if (isInternal) {
      return redirectTo(req.nextUrl.pathname === "/expert/login" ? EXPERT_HOME : internalHome);
    }
    // Allow unauthenticated users or candidates to view /admin/login
    return NextResponse.next();
  }

  // 2. Protected expert portal. Full admins may look in too; every data
  // request is still checked by Core.
  if (isExpertProtectedRequest(req)) {
    if (isInternal) return NextResponse.next();
    if (isCandidate) return redirectTo("/dashboard");
    const expertLoginUrl = req.nextUrl.clone();
    expertLoginUrl.pathname = "/expert/login";
    expertLoginUrl.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(expertLoginUrl);
  }

  // 3. Protected /admin/** routes (excluding /admin/login). The expert's
  // question-bank pages still live under /admin, so an expert is let through
  // and the console itself narrows the navigation (features/admin/access.ts).
  if (isAdminProtectedRequest(req)) {
    if (isInternal) return NextResponse.next();

    // If authenticated as non-admin Candidate/User, redirect to user dashboard
    if (isCandidate) return redirectTo("/dashboard");

    // Unauthenticated -> redirect to /admin/login with next param
    const adminLoginUrl = req.nextUrl.clone();
    adminLoginUrl.pathname = "/admin/login";
    adminLoginUrl.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(adminLoginUrl);
  }

  // 4. User /login or /signup routes
  if (isUserAuthRequest(req)) {
    if (isCandidate) return redirectTo("/dashboard");
    return NextResponse.next();
  }

  // 5. Candidate protected routes (/dashboard, /interview, etc.)
  if (isUserProtectedRequest(req)) {
    if (isAuthenticated) return NextResponse.next();

    const loginUrl = req.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /**
     * Everything except Next.js internals, the API proxy and static files, so
     * an internal session is bounced off the marketing pages and the candidate
     * app alike.
     */
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.[\\w]+$).*)",
  ],
};
