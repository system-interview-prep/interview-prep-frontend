import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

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
 * Routing only, not a security boundary. Both cookies are written by the
 * client (auth.service.ts): `intervia_session` says someone signed in, `role`
 * says which console to send them to. Anyone can forge them and reach a page
 * shell; the data on every page comes from API calls the backend authorizes
 * with the Bearer token, which never travels in a cookie.
 */
export function middleware(req: NextRequest) {
  const role = req.cookies.get("role")?.value?.toLowerCase();
  const isAuthenticated = Boolean(req.cookies.get("intervia_session")?.value);
  const isAdmin = isAuthenticated && role === "admin";
  const isCandidate =
    isAuthenticated &&
    (role === "user" || role === "candidate" || role === "student" || role === "employed");

  // 1. /admin/login route
  if (isAdminLoginRequest(req)) {
    // Keep each internal role at its own portal after sign-in.
    if (isAdmin) {
      const targetUrl = req.nextUrl.clone();
      targetUrl.pathname = req.nextUrl.pathname === "/expert/login" ? "/expert/dashboard" : "/admin/dashboard";
      targetUrl.search = "";
      return NextResponse.redirect(targetUrl);
    }
    // Allow unauthenticated users or candidates to view /admin/login
    return NextResponse.next();
  }

  // 2. Protected expert portal. QUESTION_AUTHOR sessions use the admin routing
  // cookie for compatibility, while every data request is still checked by Core.
  if (isExpertProtectedRequest(req)) {
    if (isAdmin) return NextResponse.next();
    if (isCandidate) {
      const dashboardUrl = req.nextUrl.clone();
      dashboardUrl.pathname = "/dashboard";
      dashboardUrl.search = "";
      return NextResponse.redirect(dashboardUrl);
    }
    const expertLoginUrl = req.nextUrl.clone();
    expertLoginUrl.pathname = "/expert/login";
    expertLoginUrl.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(expertLoginUrl);
  }

  // 3. Protected /admin/** routes (excluding /admin/login)
  if (isAdminProtectedRequest(req)) {
    if (isAdmin) return NextResponse.next();

    // If authenticated as non-admin Candidate/User, redirect to user dashboard
    if (isCandidate) {
      const dashboardUrl = req.nextUrl.clone();
      dashboardUrl.pathname = "/dashboard";
      dashboardUrl.search = "";
      return NextResponse.redirect(dashboardUrl);
    }

    // Unauthenticated -> redirect to /admin/login with next param
    const adminLoginUrl = req.nextUrl.clone();
    adminLoginUrl.pathname = "/admin/login";
    adminLoginUrl.searchParams.set("next", req.nextUrl.pathname);
    return NextResponse.redirect(adminLoginUrl);
  }

  // 4. User /login or /signup routes
  if (isUserAuthRequest(req)) {
    if (isAdmin) {
      const adminUrl = req.nextUrl.clone();
      adminUrl.pathname = "/admin/dashboard";
      adminUrl.search = "";
      return NextResponse.redirect(adminUrl);
    }
    if (isCandidate) {
      const userUrl = req.nextUrl.clone();
      userUrl.pathname = "/dashboard";
      userUrl.search = "";
      return NextResponse.redirect(userUrl);
    }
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
    "/login",
    "/signup",
    "/admin/:path*",
    "/expert/login",
    "/expert/:path*",
    "/dashboard",
    "/dashboard/:path*",
    "/interview/:path*",
    "/chat/:path*",
    "/voice",
    "/voice/:path*",
    "/practice",
    "/practice/:path*",
    "/interview-summary",
    "/interview-summary/:path*",
    "/interview-results",
    "/interview-results/:path*",
  ],
};
