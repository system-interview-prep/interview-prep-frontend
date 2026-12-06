// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { Pagination } from "../Pagination";

vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock("@/i18n/format", () => ({ fmt: (template: string, values: Record<string, number>) => template.replace("{from}", `${values.from}`).replace("{to}", `${values.to}`).replace("{total}", `${values.total}`).replace("{n}", `${values.n}`) }));

afterEach(() => vi.restoreAllMocks());

it("shows numbered pages and lets JD lists jump to the first and last page", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const onPageChange = vi.fn();
  try {
    await act(async () => root.render(
      <Pagination page={3} pageSize={10} total={60} onPageChange={onPageChange} showBoundaryControls />,
    ));
    expect(container.querySelector('[aria-label="pagination.page"][aria-current="page"]')?.textContent).toBe("3");
    const first = container.querySelector<HTMLButtonElement>('[aria-label="pagination.first"]');
    const last = container.querySelector<HTMLButtonElement>('[aria-label="pagination.last"]');
    expect(first).not.toBeNull();
    expect(last).not.toBeNull();
    await act(async () => first?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    await act(async () => last?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onPageChange.mock.calls).toEqual([[1], [6]]);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
