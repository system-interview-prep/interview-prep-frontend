"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filter, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import WorkspacePageHeader from "@features/resume/components/WorkspacePageHeader";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useSessionSnapshot } from "@/hooks/useSessionSnapshot";
import {
  jobProfileApi,
  type JobProfile,
} from "@features/admin/services/jobProfile.service";
import { useLanguage } from "@/i18n/LanguageProvider";
import { useAuthProfile } from "@features/auth/hooks/useAuthProfile";
import { JobInterviewCvModal } from "@features/user-dashboard/components/JobInterviewCvModal";
import CandidateJobDescriptions from "./CandidateJobDescriptions";
import { useSavedJobs } from "@features/user-dashboard/hooks/useSavedJobs";
import { useFitHistory } from "@features/matching/utils/fitHistory";
import { CursorPagination } from "@components/shared/CursorPagination";
import { withReturnTo } from "@/utils/listReturnNavigation";
import {
  JobCard,
  JobCardSkeleton,
  JobCardEmptyState,
  mapJobToJobCard,
  WorkplaceType,
} from "@/components/jobs";

/** Keep in sync with admin job profiles list (`AdminJobProfilesPanel`). */
const PAGE_SIZE = 12;

type PageStart = {
  cursor: string | undefined;
  bufferedActive: JobProfile[];
};

type JobsBoardSnapshot = {
  profiles: JobProfile[];
  pageBackStack: PageStart[];
  currentPageStart: PageStart;
  nextPageStart: PageStart | null;
  search: string;
  categoryFilter: string;
  workplaceFilter: "all" | WorkplaceType;
};

function isActiveProfile(profile: JobProfile): boolean {
  return profile.status === "ACTIVE";
}

export default function UserJobsBoard() {
  const { t, lang } = useLanguage();
  const { profile } = useAuthProfile();
  const [profiles, setProfiles] = useState<JobProfile[]>([]);
  /** Snapshot stack for previous pages to support exact back navigation. */
  const [pageBackStack, setPageBackStack] = useState<PageStart[]>([]);
  const [currentPageStart, setCurrentPageStart] = useState<PageStart>({
    cursor: undefined,
    bufferedActive: [],
  });
  const [nextPageStart, setNextPageStart] = useState<PageStart | null>(null);
  const nextPageStartRef = useRef<PageStart | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 400);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [categories, setCategories] = useState<Map<string, string>>(new Map());
  const [cvModalJob, setCvModalJob] = useState<JobProfile | null>(null);

  // Saved jobs: shared with the overview page.
  const { savedJobIds, toggleSave: handleToggleSave } = useSavedJobs();
  const fits = useFitHistory(Boolean(profile));

  // Client-side quick filter
  const [workplaceFilter, setWorkplaceFilter] = useState<"all" | WorkplaceType>("all");
  const searchParams = useSearchParams();
  const { save: saveListSnapshot, load: loadListSnapshot } = useSessionSnapshot<JobsBoardSnapshot>("candidate-jobs-list-position");
  const restoreRequested = useRef(searchParams.get("restoreJobs") === "1");
  const restoreFilterRef = useRef<{ search: string; categoryFilter: string } | null>(null);
  const restorePendingRef = useRef(false);
  const [restoreReady, setRestoreReady] = useState(false);
  const showSavedOnly = searchParams.get("view") === "my";
  const setShowSavedOnly = (show: boolean) => {
    const url = new URL(window.location.href);
    if (show) url.searchParams.set("view", "my");
    else url.searchParams.delete("view");
    window.history.replaceState(null, "", url);
  };

  const listReturnParams = new URLSearchParams(searchParams.toString());
  listReturnParams.set("restoreJobs", "1");
  const listReturnHref = `/dashboard/jobs?${listReturnParams.toString()}`;

  const prepareDetailReturn = () => {
    saveListSnapshot({
      profiles,
      pageBackStack,
      currentPageStart,
      nextPageStart: nextPageStartRef.current,
      search,
      categoryFilter,
      workplaceFilter,
    });
    window.history.replaceState(window.history.state, "", listReturnHref);
  };

  /** The page the last load tried to show, so "Thử lại" retries that page. */
  const attemptedStartRef = useRef<PageStart>({ cursor: undefined, bufferedActive: [] });

  const loadPage = useCallback(
    async (start: PageStart): Promise<boolean> => {
      attemptedStartRef.current = start;
      try {
        setLoading(true);
        setError(null);
        const collected: JobProfile[] = [];
        const bufferedActive = [...start.bufferedActive];
        let cursor: string | undefined = start.cursor;
        let reachedEnd = false;

        if (bufferedActive.length > 0) {
          const fromBuffer = bufferedActive.splice(0, PAGE_SIZE);
          collected.push(...fromBuffer);
        }

        while (collected.length < PAGE_SIZE && !reachedEnd) {
          const { data } = await jobProfileApi.list({
            limit: PAGE_SIZE,
            cursor,
            q: debouncedSearch.trim() || undefined,
            taxonomyConceptId: categoryFilter || undefined,
            order: "desc",
          });

          const activeItems = (data.items ?? []).filter(isActiveProfile);
          const need = PAGE_SIZE - collected.length;
          collected.push(...activeItems.slice(0, need));

          if (activeItems.length > need) {
            bufferedActive.push(...activeItems.slice(need));
          }

          cursor = data.nextCursor;
          if (!cursor) reachedEnd = true;
        }

        setProfiles(collected);
        setCategories((current) => {
          const next = new Map(current);
          for (const item of collected) {
            const taxonomy = item.primaryTaxonomy;
            if (taxonomy?.conceptId && taxonomy.label) next.set(taxonomy.conceptId, taxonomy.label);
          }
          return next;
        });
        setCurrentPageStart(start);
        if (bufferedActive.length > 0 || cursor) {
          const nextStart = { cursor, bufferedActive };
          nextPageStartRef.current = nextStart;
          setNextPageStart(nextStart);
        } else {
          nextPageStartRef.current = null;
          setNextPageStart(null);
        }
        return true;
      } catch {
        // Never show raw server/Axios text; the retry button below reloads this page.
        setError(t("fixApp.jobs.loadError"));
        setProfiles([]);
        nextPageStartRef.current = null;
        setNextPageStart(null);
        return false;
      } finally {
        setLoading(false);
      }
    },
    [categoryFilter, debouncedSearch, t]
  );

  useEffect(() => {
    if (restoreRequested.current) {
      const snapshot = loadListSnapshot();
      if (snapshot && Array.isArray(snapshot.profiles) && Array.isArray(snapshot.pageBackStack)) {
        setProfiles(snapshot.profiles);
        setCategories((current) => {
          const next = new Map(current);
          for (const item of snapshot.profiles) {
            if (item.primaryTaxonomy?.conceptId && item.primaryTaxonomy.label) {
              next.set(item.primaryTaxonomy.conceptId, item.primaryTaxonomy.label);
            }
          }
          return next;
        });
        setPageBackStack(snapshot.pageBackStack);
        setCurrentPageStart(snapshot.currentPageStart);
        setNextPageStart(snapshot.nextPageStart);
        nextPageStartRef.current = snapshot.nextPageStart;
        setSearch(snapshot.search);
        setCategoryFilter(snapshot.categoryFilter);
        setWorkplaceFilter(snapshot.workplaceFilter);
        setLoading(false);
        restoreFilterRef.current = { search: snapshot.search, categoryFilter: snapshot.categoryFilter };
        restorePendingRef.current = true;
      }
      const url = new URL(window.location.href);
      url.searchParams.delete("restoreJobs");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      restoreRequested.current = false;
    }
    setRestoreReady(true);
  }, [loadListSnapshot]);

  useEffect(() => {
    if (!restoreReady) return;
    if (restorePendingRef.current && restoreFilterRef.current) {
      const restoredFilter = restoreFilterRef.current;
      if (debouncedSearch.trim() !== restoredFilter.search.trim() || categoryFilter !== restoredFilter.categoryFilter) return;
      restorePendingRef.current = false;
      restoreFilterRef.current = null;
      return;
    }
    setPageBackStack([]);
    void loadPage({ cursor: undefined, bufferedActive: [] });
  }, [categoryFilter, debouncedSearch, loadPage, restoreReady]);

  const handleNextPage = () => {
    if (!nextPageStart || loading) return;
    const from = currentPageStart;
    void loadPage(nextPageStart).then((ok) => {
      if (ok) setPageBackStack((s) => [...s, from]);
    });
  };

  const handlePrevPage = () => {
    if (pageBackStack.length === 0 || loading) return;
    const prevStart = pageBackStack[pageBackStack.length - 1];
    void loadPage(prevStart).then((ok) => {
      if (ok) setPageBackStack((s) => s.slice(0, -1));
    });
  };

  const currentPage = pageBackStack.length + 1;
  const handleFirstPage = () => {
    if (currentPage === 1 || loading) return;
    void loadPage({ cursor: undefined, bufferedActive: [] }).then((ok) => {
      if (ok) setPageBackStack([]);
    });
  };
  const handlePageChange = (targetPage: number) => {
    if (loading || targetPage < 1 || targetPage === currentPage) return;
    if (targetPage === currentPage + 1) {
      handleNextPage();
      return;
    }
    if (targetPage < currentPage) {
      const start = pageBackStack[targetPage - 1];
      if (!start) return;
      void loadPage(start).then((ok) => {
        if (ok) setPageBackStack((stack) => stack.slice(0, targetPage - 1));
      });
    }
  };
  const handleLastPage = async () => {
    if (loading || !nextPageStartRef.current) return;
    const traversedStarts: PageStart[] = [];
    let nextStart = nextPageStartRef.current;
    while (nextStart) {
      traversedStarts.push(nextStart);
      const ok = await loadPage(nextStart);
      if (!ok) {
        traversedStarts.pop();
        break;
      }
      nextStart = nextPageStartRef.current;
    }
    setPageBackStack((stack) => [...stack, ...traversedStarts]);
  };

  // Filter profiles on client by workplaceType or saved status if selected
  const visibleProfiles = useMemo(() => {
    return profiles.filter((p) => {
      if (showSavedOnly && !savedJobIds.has(p.id)) {
        return false;
      }
      if (workplaceFilter !== "all") {
        const card = mapJobToJobCard(p);
        if (card.location?.workplaceType !== workplaceFilter) {
          return false;
        }
      }
      return true;
    });
  }, [profiles, showSavedOnly, savedJobIds, workplaceFilter]);

  /** "Đã lưu" / "Từ xa" / "Linh hoạt" only filter the page already loaded. */
  const clientFilterActive = showSavedOnly || workplaceFilter !== "all";
  const hasOtherPages = pageBackStack.length > 0 || nextPageStart !== null;

  const handleClearFilters = () => {
    setSearch("");
    setCategoryFilter("");
    setWorkplaceFilter("all");
    setShowSavedOnly(false);
  };

  const emptyState = clientFilterActive && profiles.length > 0 ? (
    <JobCardEmptyState
      title={t("fixApp.jobs.emptyOnPage")}
      description={t("fixApp.jobs.emptyOnPageDesc")}
      onClearFilters={handleClearFilters}
    />
  ) : (
    <JobCardEmptyState
      onClearFilters={search || categoryFilter || clientFilterActive ? handleClearFilters : undefined}
    />
  );

  return (
    <div className="min-w-0 space-y-6 sm:space-y-8">
      <WorkspacePageHeader
        title={t("userDash.jobProfiles.pageTitle")}
        subtitle={t("userDash.jobProfiles.pageSubtitle")}
      />


      {/* Search & Quick Filters Bar */}
      <div className="grid gap-3 rounded-2xl border border-[#DCE4F3] bg-white p-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:items-center xl:grid-cols-[minmax(12rem,1fr)_minmax(10rem,17rem)_auto]">
        {/* Search input */}
        <div className="relative min-w-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4.5 -translate-y-1/2 text-[#607096]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("fixApp.jobs.searchPlaceholder")}
            className="h-10 w-full rounded-xl border border-[#DCE4F3] bg-[#F8FAFC] py-2 pl-10 pr-4 text-sm text-[#14244B] outline-none transition placeholder:text-[#607096] focus:bg-white focus:ring-2 focus:ring-[#204195]"
            aria-label={t("fixApp.jobs.searchPlaceholder")}
          />
        </div>

        {/* Category filter backed by the active taxonomy concept ID. */}
        <div className="relative min-w-0">
          <Filter className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#607096]" aria-hidden="true" />
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
            aria-label={t("userDash.jobProfiles.categoryFilter")}
            className="h-10 w-full appearance-none rounded-xl border border-[#DCE4F3] bg-[#F8FAFC] py-2 pl-10 pr-8 text-sm font-medium text-[#14244B] outline-none transition focus:bg-white focus:ring-2 focus:ring-[#204195]"
          >
            <option value="">{t("userDash.jobProfiles.allCategories")}</option>
            {[...categories.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </div>

        {/* Quick filter pills */}
        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2 xl:col-span-1">
          <button
            type="button"
            onClick={() => {
              setWorkplaceFilter("all");
              setShowSavedOnly(false);
            }}
            aria-pressed={workplaceFilter === "all" && !showSavedOnly}
            className={`h-9 rounded-full px-4 text-[13px] font-semibold transition-colors ${
              workplaceFilter === "all" && !showSavedOnly
                ? "bg-[#14244B] text-white"
                : "bg-[#F8FAFC] text-[#607096] hover:bg-[#F0F4FC] hover:text-[#14244B]"
            }`}
          >
            {t("interview.cvAnalysis.reqFilterAll")}
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkplaceFilter("remote");
              setShowSavedOnly(false);
            }}
            aria-pressed={workplaceFilter === "remote" && !showSavedOnly}
            className={`h-9 rounded-full px-4 text-[13px] font-semibold transition-colors ${
              workplaceFilter === "remote" && !showSavedOnly
                ? "bg-[#14244B] text-white"
                : "bg-[#F8FAFC] text-[#607096] hover:bg-[#F0F4FC] hover:text-[#14244B]"
            }`}
          >
            {t("jobs.workplace.remote")}
          </button>

          <button
            type="button"
            onClick={() => {
              setWorkplaceFilter("hybrid");
              setShowSavedOnly(false);
            }}
            aria-pressed={workplaceFilter === "hybrid" && !showSavedOnly}
            className={`h-9 rounded-full px-4 text-[13px] font-semibold transition-colors ${
              workplaceFilter === "hybrid" && !showSavedOnly
                ? "bg-[#14244B] text-white"
                : "bg-[#F8FAFC] text-[#607096] hover:bg-[#F0F4FC] hover:text-[#14244B]"
            }`}
          >
            {t("jobs.workplace.hybrid")}
          </button>

          <button
            type="button"
            onClick={() => setShowSavedOnly(!showSavedOnly)}
            aria-pressed={showSavedOnly}
            className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors ${
              showSavedOnly
                ? "bg-[#14244B] text-white"
                : "bg-[#F8FAFC] text-[#607096] hover:bg-[#F0F4FC] hover:text-[#14244B]"
            }`}
          >
            <span>{lang === "vi" ? "Việc làm của tôi" : "My jobs"}</span>
          </button>
        </div>
      </div>

      {showSavedOnly && (
        <CandidateJobDescriptions emptyState={!loading && !error && visibleProfiles.length === 0 ? emptyState : null} />
      )}

      {/* Loading State: Grid of modern Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label={t("admin.jobProfile.loading")}>
          {Array.from({ length: 6 }).map((_, item) => (
            <JobCardSkeleton key={item} />
          ))}
        </div>
      ) : error ? (
        <div
          className="flex flex-col gap-3 rounded-2xl border border-[#F5C2C2] bg-[#FDF2F2] px-4 py-3 text-sm text-[#C43B3B] sm:flex-row sm:items-center sm:justify-between"
          role="alert"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadPage(attemptedStartRef.current)}
            className="inline-flex h-9 w-fit shrink-0 items-center rounded-xl bg-white px-4 text-[13px] font-semibold text-[#14244B] border border-[#DCE4F3] transition-colors hover:bg-[#F0F4FC]"
          >
            {t("fixApp.common.retry")}
          </button>
        </div>
      ) : (
        <>
          {visibleProfiles.length === 0 ? (
            showSavedOnly ? null : emptyState
          ) : (
            /* Job Cards Grid */
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visibleProfiles.map((p) => {
                const cardData = mapJobToJobCard(p, { savedJobIds, fit: fits[p.id] });
                return (
                  <JobCard
                    key={p.id}
                    job={cardData}
                    onToggleSave={handleToggleSave}
                    onInterview={() => setCvModalJob(p)}
                    href={withReturnTo(`/dashboard/jobs/${encodeURIComponent(p.id)}`, listReturnHref)}
                    onClick={prepareDetailReturn}
                  />
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {visibleProfiles.length > 0 || (clientFilterActive && hasOtherPages) ? (
            <CursorPagination
              page={currentPage}
              hasNextPage={Boolean(nextPageStart)}
              loading={loading}
              onFirst={handleFirstPage}
              onPrevious={handlePrevPage}
              onNext={handleNextPage}
              onLast={() => void handleLastPage()}
              onPageChange={handlePageChange}
            />
          ) : null}
        </>
      )}

      {/* CV Selection Modal for Mock Interview */}
      <JobInterviewCvModal
        open={cvModalJob !== null}
        jobTitle={cvModalJob?.title ?? ""}
        jobProfileId={cvModalJob?.id}
        onClose={() => setCvModalJob(null)}
      />
    </div>
  );
}
