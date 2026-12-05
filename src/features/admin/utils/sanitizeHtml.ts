import DOMPurify from "dompurify";

/**
 * HTML that did not come from our own code (a job description returned by the
 * parsing worker, i.e. an LLM reading an uploaded file) is sanitized before it
 * is handed to `dangerouslySetInnerHTML`. Keeps formatting tags, drops scripts,
 * event handlers and javascript: URLs. Without a DOM (SSR) it returns "" so no
 * raw markup is ever emitted.
 */
export function sanitizeHtml(value: string): string {
  if (typeof window === "undefined" || typeof DOMPurify.sanitize !== "function") return "";
  return DOMPurify.sanitize(String(value ?? ""), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "input", "iframe"],
    ADD_ATTR: ["target"],
  });
}
