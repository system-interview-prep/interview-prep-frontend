// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import CandidateJobDescriptions from "../components/CandidateJobDescriptions";

const get = vi.hoisted(() => vi.fn());
vi.mock("@lib/apiClient", () => ({ default: { get } }));
vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ lang: "vi" }) }));
vi.mock("@features/admin/components/job-description/JobDescriptionStructuredView", () => ({ default: () => null }));
vi.mock("../components/JobInterviewCvModal", () => ({ JobInterviewCvModal: () => null }));

it.each([true, false])("shows the empty result only when there are no candidate jobs (jobs=%s)", async (hasJobs) => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  get.mockResolvedValue({
    data: {
      items: hasJobs ? [
        { id: "jd-1", title: "OJT AI Engineer", filename: "jd.txt", status: "DONE" },
        { id: "jd-2", title: "", filename: "new.pdf", status: "PENDING" },
      ] : [],
      nextOffset: null,
    },
  });
  try {
    await act(async () => root.render(<CandidateJobDescriptions emptyState={<p>Không có kết quả</p>} />));
    expect(container.querySelectorAll("article")).toHaveLength(hasJobs ? 2 : 0);
    expect(container.textContent?.includes("Không có kết quả")).toBe(!hasJobs);
    if (hasJobs) {
      expect(container.querySelector("article h3")?.textContent).toBe("OJT AI Engineer");
      expect(container.querySelector("article")?.textContent).toContain("Bắt đầu phỏng vấn");
    }
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
