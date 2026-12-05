// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { sanitizeHtml } from "../sanitizeHtml";

describe("sanitizeHtml (S8: worker/LLM job description HTML)", () => {
  it("drops scripts, event handlers and javascript: links", () => {
    const out = sanitizeHtml(
      '<p>Yêu cầu</p><img src=x onerror="alert(1)"><script>alert(2)</script>' +
        '<a href="javascript:alert(3)">x</a><iframe src="https://evil"></iframe>',
    );
    expect(out).toContain("<p>Yêu cầu</p>");
    expect(out).not.toMatch(/onerror|<script|javascript:|<iframe/i);
  });

  it("keeps the formatting a description needs", () => {
    const out = sanitizeHtml("<h3>Mô tả</h3><ul><li><strong>Python</strong></li></ul><a href=\"https://x.io\">link</a>");
    expect(out).toBe('<h3>Mô tả</h3><ul><li><strong>Python</strong></li></ul><a href="https://x.io">link</a>');
  });

  it("returns an empty string for empty input", () => {
    expect(sanitizeHtml("")).toBe("");
  });
});
