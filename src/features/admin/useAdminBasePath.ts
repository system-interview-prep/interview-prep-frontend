"use client";

import { usePathname } from "next/navigation";

/**
 * The portal the shared Question Bank, rubric and blueprint components run in:
 * `/expert` for the interview expert's portal, `/admin` for the admin console.
 * Links and breadcrumbs stay inside the current portal, so an expert never
 * bounces through the admin shell (which would only redirect them back).
 */
export function basePathOf(pathname: string | null | undefined): "/admin" | "/expert" {
  return pathname === "/expert" || (pathname ?? "").startsWith("/expert/") ? "/expert" : "/admin";
}

export function useAdminBasePath(): "/admin" | "/expert" {
  return basePathOf(usePathname());
}
