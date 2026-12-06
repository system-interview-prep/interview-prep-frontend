export function jobDescriptionListHref(pageValue: string | null | undefined): string {
  const page = Number.parseInt(pageValue ?? "1", 10);
  return Number.isFinite(page) && page > 1
    ? `/admin/job-descriptions?page=${page}`
    : "/admin/job-descriptions";
}

export function jobDescriptionDetailHref(id: string, page: number): string {
  return `/admin/job-descriptions/${encodeURIComponent(id)}?fromPage=${page}`;
}
