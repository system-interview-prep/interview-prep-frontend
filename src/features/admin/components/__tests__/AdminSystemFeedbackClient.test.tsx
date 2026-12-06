// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import AdminSystemFeedbackClient from "../AdminSystemFeedbackClient";

const { list, updateStatus, feedback, t, replace, search } = vi.hoisted(() => ({
  list: vi.fn(),
  updateStatus: vi.fn(),
  t: (key: string) => key,
  replace: vi.fn(),
  search: "page=8",
  feedback: {
    id: "fb-1",
    user_id: "user-1",
    user_name: "A Candidate",
    user_email: "candidate@example.com",
    context_type: "matching",
    context_id: "match-1",
    context_title: "Senior Engineer",
    context_url: "/admin/job-descriptions/jd-1",
    rating: "not_helpful",
    category: "incorrect_result",
    comment: "The result missed an important requirement.",
    context_snapshot: { feature: "matching-result" },
    status: "open",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
  },
}));

vi.mock("@features/admin/services/systemFeedback.service", () => ({
  systemFeedbackAdminApi: { list, updateStatus },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/feedback",
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ t, lang: "en" }) }));
vi.mock("../primitives/AdminPageHeader", () => ({ default: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@components/shared/Pagination", () => ({ Pagination: () => null }));

it("loads feedback, opens its details, and saves an updated status", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  list.mockResolvedValue({ data: { items: [feedback], total: 1, limit: 25, offset: 0 } });
  updateStatus.mockResolvedValue({ data: { feedback: { ...feedback, status: "resolved" } } });
  try {
    await act(async () => root.render(<AdminSystemFeedbackClient />));
    expect(list).toHaveBeenCalledWith(25, 175);
    const contextButton = [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "admin.feedback.context.matching");
    await act(async () => contextButton?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(container.textContent).toContain(feedback.comment);
    expect(container.querySelector('a[href="/admin/users/user-1?returnTo=%2Fadmin%2Ffeedback%3Fpage%3D8"]')?.textContent).toBe("A Candidate");
    expect(container.querySelector('a[href="/admin/job-descriptions/jd-1?returnTo=%2Fadmin%2Ffeedback%3Fpage%3D8"]')?.textContent).toBe("Senior Engineer");

    const status = container.querySelector("select");
    if (!status) throw new Error("Status selector was not rendered");
    await act(async () => {
      status.value = "resolved";
      status.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const save = [...container.querySelectorAll("button")]
      .find((button) => button.textContent === "admin.feedback.saveStatus");
    await act(async () => save?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(updateStatus).toHaveBeenCalledWith("fb-1", "resolved");
    expect(container.textContent).toContain("admin.feedback.statusSaved");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
    list.mockReset();
    updateStatus.mockReset();
  }
});
