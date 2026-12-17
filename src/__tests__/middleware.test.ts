import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

const BASE = "https://phongvan.app";

function request(path: string, cookies: Record<string, string> = {}) {
  const req = new NextRequest(new URL(path, BASE));
  for (const [name, value] of Object.entries(cookies)) req.cookies.set(name, value);
  return req;
}

const admin = { intervia_session: "1", role: "admin" };
const expert = { intervia_session: "1", role: "expert" };
const candidate = { intervia_session: "1", role: "user" };

function location(res: ReturnType<typeof middleware>) {
  const raw = res.headers.get("location");
  return raw ? new URL(raw).pathname : null;
}

describe("middleware: internal roles never see the candidate app", () => {
  const candidateSurfaces = [
    "/",
    "/dashboard",
    "/dashboard/cvs",
    "/dashboard/profile",
    "/interview/select",
    "/practice",
    "/pricing",
    "/login",
    "/signup",
  ];

  it.each(candidateSurfaces)("sends an admin on %s back to /admin/dashboard", (path) => {
    expect(location(middleware(request(path, admin)))).toBe("/admin/dashboard");
  });

  it.each(candidateSurfaces)("sends an expert on %s back to /expert/dashboard", (path) => {
    expect(location(middleware(request(path, expert)))).toBe("/expert/dashboard");
  });

  it("leaves /logout reachable so an internal actor can sign out", () => {
    expect(location(middleware(request("/logout", admin)))).toBeNull();
    expect(location(middleware(request("/logout", expert)))).toBeNull();
  });
});

describe("middleware: consoles", () => {
  it("lets an admin into /admin and /expert", () => {
    expect(location(middleware(request("/admin/users", admin)))).toBeNull();
    expect(location(middleware(request("/expert/question-bank", admin)))).toBeNull();
  });

  it("lets an expert into their portal and the shared question-bank pages", () => {
    expect(location(middleware(request("/expert/question-bank", expert)))).toBeNull();
    expect(location(middleware(request("/admin/question-bank", expert)))).toBeNull();
  });

  it("sends a signed-in internal actor away from the login doors", () => {
    expect(location(middleware(request("/admin/login", admin)))).toBe("/admin/dashboard");
    expect(location(middleware(request("/expert/login", expert)))).toBe("/expert/dashboard");
  });
});

describe("middleware: candidates and guests are unchanged", () => {
  it("keeps a candidate out of the internal consoles", () => {
    expect(location(middleware(request("/admin/users", candidate)))).toBe("/dashboard");
    expect(location(middleware(request("/expert/dashboard", candidate)))).toBe("/dashboard");
  });

  it("lets a candidate use the app and skips the auth pages", () => {
    expect(location(middleware(request("/dashboard/cvs", candidate)))).toBeNull();
    expect(location(middleware(request("/login", candidate)))).toBe("/dashboard");
  });

  it("sends a guest to the right login door", () => {
    expect(location(middleware(request("/admin/users")))).toBe("/admin/login");
    expect(location(middleware(request("/expert/dashboard")))).toBe("/expert/login");
    expect(location(middleware(request("/dashboard/cvs")))).toBe("/login");
  });

  it("still shows a guest the landing page and the dashboard preview", () => {
    expect(location(middleware(request("/")))).toBeNull();
    expect(location(middleware(request("/dashboard")))).toBeNull();
  });
});
