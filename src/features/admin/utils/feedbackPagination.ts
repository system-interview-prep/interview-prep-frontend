import { safeListReturnTo } from "@/utils/listReturnNavigation";

export function feedbackPageFromParam(value: string | null | undefined): number {
  const page = Number.parseInt(value ?? "1", 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export function feedbackPageHref(pathname: string, currentSearch: string, page: number): string {
  const params = new URLSearchParams(currentSearch);
  if (page <= 1) params.delete("page");
  else params.set("page", String(page));
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export { withReturnTo as withAdminReturnTo } from "@/utils/listReturnNavigation";

export function safeAdminReturnTo(value: string | null | undefined, fallback: string): string {
  return safeListReturnTo(value, "/admin/", fallback);
}
