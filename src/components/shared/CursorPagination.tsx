"use client";

import { useLanguage } from "@/i18n/LanguageProvider";

export function cursorPageNumbers(currentPage: number, hasNextPage: boolean): number[] {
  return [...new Set([1, currentPage - 1, currentPage, ...(hasNextPage ? [currentPage + 1] : [])])]
    .filter((page) => page > 0)
    .sort((left, right) => left - right);
}

export function CursorPagination({
  page,
  hasNextPage,
  loading,
  onFirst,
  onPrevious,
  onNext,
  onLast,
  onPageChange,
}: {
  page: number;
  hasNextPage: boolean;
  loading: boolean;
  onFirst: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onLast: () => void;
  onPageChange: (page: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <nav className="flex flex-wrap items-center justify-center gap-3 pt-4" aria-label={t("pagination.aria")}>
      <button type="button" onClick={onFirst} disabled={loading || page === 1} className="inline-flex h-10 items-center justify-center rounded-xl border border-[#DCE4F3] bg-white px-3 text-sm font-semibold text-[#14244B] hover:bg-[#F0F4FC] disabled:cursor-not-allowed disabled:opacity-40">
        {t("pagination.first")}
      </button>
      <button type="button" onClick={onPrevious} disabled={loading || page === 1} className="inline-flex h-10 min-w-[6.5rem] items-center justify-center gap-1.5 rounded-xl border border-[#DCE4F3] bg-white px-5 text-sm font-semibold text-[#14244B] hover:bg-[#F0F4FC] disabled:cursor-not-allowed disabled:opacity-40">
        <span aria-hidden="true">←</span>{t("userDash.jobProfiles.pagePrev")}
      </button>
      {cursorPageNumbers(page, hasNextPage).map((number) => (
        <button
          key={number}
          type="button"
          onClick={() => onPageChange(number)}
          disabled={loading || number > page + (hasNextPage ? 1 : 0)}
          aria-current={number === page ? "page" : undefined}
          aria-label={t("pagination.page").replace("{n}", String(number))}
          className={`grid h-10 min-w-10 place-items-center rounded-xl border px-3 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${number === page ? "border-[#204195] bg-[#204195] text-white" : "border-[#DCE4F3] bg-white text-[#14244B] hover:bg-[#F0F4FC]"}`}
        >
          {number}
        </button>
      ))}
      <button type="button" onClick={onNext} disabled={loading || !hasNextPage} className="inline-flex h-10 min-w-[6.5rem] items-center justify-center gap-1.5 rounded-xl bg-[#204195] px-5 text-sm font-semibold text-white hover:bg-[#183275] disabled:cursor-not-allowed disabled:opacity-40">
        {t("userDash.jobProfiles.pageNext")}<span aria-hidden="true">→</span>
      </button>
      <button type="button" onClick={onLast} disabled={loading || !hasNextPage} className="inline-flex h-10 items-center justify-center rounded-xl border border-[#DCE4F3] bg-white px-3 text-sm font-semibold text-[#14244B] hover:bg-[#F0F4FC] disabled:cursor-not-allowed disabled:opacity-40">
        {t("pagination.last")}
      </button>
    </nav>
  );
}
