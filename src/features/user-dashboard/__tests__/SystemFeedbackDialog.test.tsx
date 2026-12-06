// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { SystemFeedbackDialog } from "../components/SystemFeedbackDialog";

const submit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/apiClient", () => ({ systemFeedbackApi: { submit } }));
vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ t: (key: string) => key }) }));

afterEach(() => {
  submit.mockReset();
});

it("lets the user skip the optional form without submitting", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const onClose = vi.fn();
  try {
    await act(async () => root.render(<SystemFeedbackDialog open onClose={onClose} />));
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    const skip = [...container.querySelectorAll("button")].find((button) => button.textContent === "systemFeedback.skip");
    expect(skip).toBeDefined();
    await act(async () => skip?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(onClose).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("sends a general rating and shows confirmation", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  submit.mockResolvedValue({ data: { feedback: { id: "feedback-1" } } });
  try {
    await act(async () => root.render(<SystemFeedbackDialog open onClose={() => undefined} />));
    const helpful = [...container.querySelectorAll("button")].find((button) => button.textContent === "systemFeedback.helpful");
    await act(async () => helpful?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const send = [...container.querySelectorAll("button")].find((button) => button.textContent?.includes("systemFeedback.submit"));
    await act(async () => send?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(submit).toHaveBeenCalledWith({
      contextType: "general",
      idempotencyKey: expect.any(String),
      rating: "helpful",
      category: undefined,
      comment: undefined,
      contextId: undefined,
    });
    expect(container.textContent).toContain("systemFeedback.sent");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("keeps matching and interview feedback independent in the combined form", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  submit.mockResolvedValue({ data: { feedback: { id: "feedback-1" } } });
  try {
    await act(async () => root.render(
      <SystemFeedbackDialog
        open
        onClose={() => undefined}
        contexts={[
          { contextType: "matching", contextId: "match-1", title: "Matching" },
          { contextType: "interview", contextId: "session-1", title: "Interview" },
        ]}
      />
    ));
    const sections = [...container.querySelectorAll("section")];
    expect(sections).toHaveLength(2);
    for (const section of sections) {
      const helpful = [...section.querySelectorAll("button")].find((button) => button.textContent === "systemFeedback.helpful");
      await act(async () => helpful?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
      const send = [...section.querySelectorAll("button")].find((button) => button.textContent?.includes("systemFeedback.submit"));
      await act(async () => send?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    }
    expect(submit).toHaveBeenCalledTimes(2);
    expect(submit.mock.calls.map(([payload]) => [payload.contextType, payload.contextId])).toEqual([
      ["matching", "match-1"],
      ["interview", "session-1"],
    ]);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
