export function withReturnTo(href: string, returnTo: string): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  const [path, query = ""] = href.split("?", 2);
  const params = new URLSearchParams(query);
  params.set("returnTo", returnTo);
  return `${path}?${params.toString()}`;
}

export function safeListReturnTo(
  value: string | null | undefined,
  allowedPath: string,
  fallback: string,
): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return fallback;
  try {
    const parsed = new URL(value, "https://intervia.local");
    const base = allowedPath.endsWith("/") ? allowedPath.slice(0, -1) : allowedPath;
    const matches = parsed.pathname === base || parsed.pathname.startsWith(`${base}/`);
    return matches ? `${parsed.pathname}${parsed.search}${parsed.hash}` : fallback;
  } catch {
    return fallback;
  }
}
