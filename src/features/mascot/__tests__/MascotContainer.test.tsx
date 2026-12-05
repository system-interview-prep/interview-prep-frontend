import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));

import { MascotContainer, clampBottom } from "../components/MascotContainer";

function withWindowHeight(height: number, run: () => void) {
  const previous = Reflect.get(globalThis, "window");
  Reflect.set(globalThis, "window", { innerHeight: height });
  try {
    run();
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "window");
    else Reflect.set(globalThis, "window", previous);
  }
}

describe("Vi launcher", () => {
  afterEach(() => vi.clearAllMocks());

  it("offers collapsing to a circle and says the launcher can be moved", () => {
    const html = renderToStaticMarkup(<MascotContainer line={null} />);

    expect(html).toContain("Thu gọn Vi");
    expect(html).toContain("Kéo lên hoặc xuống để dời Vi");
    // Server render has no stored preference: Vi stays expanded and in place.
    expect(html).toContain("Mở Vi,");
    expect(html).not.toContain("style=\"bottom");
  });

  it("keeps a dragged launcher inside the window", () => {
    withWindowHeight(800, () => {
      expect(clampBottom(400)).toBe(400);
      // Above the top edge, and below the bottom edge.
      expect(clampBottom(5000)).toBe(800 - 72 - 8);
      expect(clampBottom(-120)).toBe(8);
    });
    // A window shorter than the launcher still leaves it on screen.
    withWindowHeight(40, () => expect(clampBottom(500)).toBe(8));
  });
});
