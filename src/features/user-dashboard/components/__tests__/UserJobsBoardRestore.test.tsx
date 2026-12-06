// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import UserJobsBoard from "../UserJobsBoard";

const { list, translate } = vi.hoisted(() => ({ list: vi.fn(), translate: (key: string) => key }));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("restoreJobs=1") }));
vi.mock("@/hooks/useDebouncedValue", () => ({ useDebouncedValue: (value: string) => value }));
vi.mock("@features/admin/services/jobProfile.service", () => ({ jobProfileApi: { list } }));
vi.mock("@/i18n/LanguageProvider", () => ({ useLanguage: () => ({ t: translate, lang: "en" }) }));
vi.mock("@features/auth/hooks/useAuthProfile", () => ({ useAuthProfile: () => ({ profile: null }) }));
vi.mock("@features/user-dashboard/hooks/useSavedJobs", () => ({ useSavedJobs: () => ({ savedJobIds: new Set(), toggleSave: vi.fn() }) }));
vi.mock("@features/matching/utils/fitHistory", () => ({ useFitHistory: () => ({}) }));
vi.mock("@features/resume/components/WorkspacePageHeader", () => ({ default: () => <header /> }));
vi.mock("@features/user-dashboard/components/JobInterviewCvModal", () => ({ JobInterviewCvModal: () => null }));
vi.mock("../CandidateJobDescriptions", () => ({ default: () => null }));
vi.mock("@components/shared/CursorPagination", () => ({ CursorPagination: ({ page }: { page: number }) => <output>page-{page}</output> }));
vi.mock("@/components/jobs", () => ({
  JobCard: ({ job, href, onClick }: { job: { id: string; title: string }; href: string; onClick: () => void }) => (
    <button type="button" data-href={href} onClick={onClick}>{job.title}</button>
  ),
  JobCardSkeleton: () => <div />,
  JobCardEmptyState: () => <div />,
  mapJobToJobCard: (profile: { id: string; title: string }) => profile,
}));

it("restores the candidate jobs cursor page and saves it before opening a detail", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.history.replaceState({}, "", "/dashboard/jobs?restoreJobs=1");
  const profile = { id: "jd-8", title: "Page eight role", status: "ACTIVE", primaryTaxonomy: null };
  const snapshot = {
    profiles: [profile],
    pageBackStack: Array.from({ length: 7 }, (_, index) => ({ cursor: `cursor-${index + 1}`, bufferedActive: [] })),
    currentPageStart: { cursor: "cursor-8", bufferedActive: [] },
    nextPageStart: { cursor: "cursor-9", bufferedActive: [] },
    search: "",
    categoryFilter: "",
    workplaceFilter: "all",
  };
  window.sessionStorage.setItem("candidate-jobs-list-position", JSON.stringify(snapshot));
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<UserJobsBoard />));
    expect(container.textContent).toContain("page-8");
    expect(list).not.toHaveBeenCalled();
    const card = container.querySelector<HTMLButtonElement>("button[data-href]");
    expect(card?.dataset.href).toContain("returnTo=%2Fdashboard%2Fjobs%3FrestoreJobs%3D1");
    await act(async () => card?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const saved = JSON.parse(window.sessionStorage.getItem("candidate-jobs-list-position") || "null");
    expect(saved.pageBackStack).toHaveLength(7);
    expect(window.location.pathname).toBe("/dashboard/jobs");
    expect(window.location.search).toBe("?restoreJobs=1");
  } finally {
    await act(async () => root.unmount());
    window.sessionStorage.clear();
    vi.unstubAllGlobals();
    list.mockReset();
  }
});
