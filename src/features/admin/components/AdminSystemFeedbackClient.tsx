"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageSquareQuote, RefreshCw } from "lucide-react";
import AdminPageHeader from "./primitives/AdminPageHeader";
import { Pagination } from "@components/shared/Pagination";
import { useLanguage } from "@/i18n/LanguageProvider";
import {
  systemFeedbackAdminApi,
  type AdminSystemFeedback,
  type SystemFeedbackStatus,
} from "@features/admin/services/systemFeedback.service";
import { feedbackPageFromParam, feedbackPageHref, withAdminReturnTo } from "@features/admin/utils/feedbackPagination";

const PAGE_SIZE = 25;
const STATUS_OPTIONS: SystemFeedbackStatus[] = ["open", "reviewing", "resolved"];

function formatDate(value: string, lang: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(lang === "vi" ? "vi-VN" : "en-US", { dateStyle: "medium", timeStyle: "short" });
}

export default function AdminSystemFeedbackClient() {
  const { t, lang } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<AdminSystemFeedback[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(() => feedbackPageFromParam(searchParams.get("page")));
  const [selected, setSelected] = useState<AdminSystemFeedback | null>(null);
  const [nextStatus, setNextStatus] = useState<SystemFeedbackStatus>("open");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await systemFeedbackAdminApi.list(PAGE_SIZE, (page - 1) * PAGE_SIZE);
      setItems(data.items);
      setTotal(data.total);
      setSelected((current) => current ? data.items.find((item) => item.id === current.id) ?? null : null);
    } catch {
      setError(t("admin.feedback.loadError"));
    } finally {
      setLoading(false);
    }
  }, [page, t]);

  useEffect(() => { void loadPage(); }, [loadPage]);

  useEffect(() => {
    const currentPage = feedbackPageFromParam(searchParams.get("page"));
    if (currentPage === page) return;
    router.replace(feedbackPageHref(pathname, searchParams.toString(), page), { scroll: false });
  }, [page, pathname, router, searchParams]);

  const selectFeedback = (item: AdminSystemFeedback) => {
    setSelected(item);
    setNextStatus(item.status);
    setNotice(null);
  };

  const saveStatus = async () => {
    if (!selected || nextStatus === selected.status) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { data } = await systemFeedbackAdminApi.updateStatus(selected.id, nextStatus);
      setSelected(data.feedback);
      setItems((current) => current.map((item) => item.id === data.feedback.id ? data.feedback : item));
      setNotice(t("admin.feedback.statusSaved"));
    } catch {
      setError(t("admin.feedback.saveError"));
    } finally {
      setSaving(false);
    }
  };

  const contextLabel = (context: AdminSystemFeedback["context_type"]) => t(`admin.feedback.context.${context}`);
  const returnTo = feedbackPageHref(pathname, searchParams.toString(), page);
  const detailLink = (href: string) => withAdminReturnTo(href, returnTo);
  const contextTitle = (item: AdminSystemFeedback) => {
    if (item.context_title) return item.context_title;
    if (item.context_type === "practice_progress" && item.context_id?.startsWith("progress-")) {
      return `${t("admin.feedback.context.practice_progress")} · ${item.context_id.slice("progress-".length)}`;
    }
    return contextLabel(item.context_type);
  };
  const statusLabel = (status: SystemFeedbackStatus) => t(`admin.feedback.status.${status}`);
  const ratingLabel = (rating: AdminSystemFeedback["rating"]) => rating ? t(`admin.feedback.rating.${rating}`) : t("admin.feedback.noRating");

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={t("admin.feedback.title")}
        description={t("admin.feedback.subtitle")}
        breadcrumbs={[
          { label: t("admin.sidebar.group.system") },
          { label: t("admin.sidebar.feedback") },
        ]}
        primaryAction={
          <button type="button" onClick={() => void loadPage()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-[#DCE4F3] bg-white px-3 text-xs font-semibold text-[#204195] hover:bg-[#F5F8FF] disabled:opacity-50">
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            {t("admin.feedback.refresh")}
          </button>
        }
      />

      <div className="flex items-center justify-between rounded-2xl border border-[#DCE4F3] bg-white px-4 py-3 text-sm">
        <span className="font-semibold text-[#14244B]">{t("admin.feedback.total")}</span>
        <span className="rounded-full bg-[#EEF2FD] px-3 py-1 font-bold tabular-nums text-[#204195]">{total}</span>
      </div>

      {error && <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800" role="status">{notice}</p>}

      <div className="overflow-hidden rounded-2xl border border-[#DCE4F3] bg-white">
        {loading ? (
          <div className="space-y-3 p-5" role="status" aria-label={t("admin.feedback.loading")}>
            {[0, 1, 2, 3].map((row) => <div key={row} className="h-12 animate-pulse rounded-xl bg-[#F2F5FC]" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-5 py-14 text-center">
            <MessageSquareQuote className="mx-auto size-8 text-[#8A98B8]" />
            <p className="mt-3 text-sm font-semibold text-[#14244B]">{t("admin.feedback.empty")}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-[#607096]">
                <tr>
                  <th className="px-4 py-3">{t("admin.feedback.date")}</th>
                  <th className="px-4 py-3">{t("admin.feedback.context")}</th>
                  <th className="px-4 py-3">{t("admin.feedback.rating")}</th>
                  <th className="px-4 py-3">{t("admin.feedback.comment")}</th>
                  <th className="px-4 py-3">{t("admin.feedback.status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEFF8]">
                {items.map((item) => (
                  <tr key={item.id} className={`transition-colors hover:bg-[#F8FAFC] ${selected?.id === item.id ? "bg-[#F5F8FF]" : ""}`}>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-[#607096]">{formatDate(item.created_at, lang)}</td>
                    <td className="px-4 py-3 font-semibold text-[#14244B]">
                      <button type="button" onClick={() => selectFeedback(item)} className="text-left hover:text-[#204195] hover:underline">{contextLabel(item.context_type)}</button>
                      <span className="mt-0.5 block max-w-[16rem] truncate text-[11px] font-normal text-[#607096]" title={contextTitle(item)}>{contextTitle(item)}</span>
                    </td>
                    <td className="px-4 py-3 text-xs">{ratingLabel(item.rating)}</td>
                    <td className="max-w-xs px-4 py-3 text-xs text-[#607096]"><span className="line-clamp-2">{item.comment || item.category || "—"}</span></td>
                    <td className="px-4 py-3"><span className="rounded-full bg-[#F0F4FC] px-2.5 py-1 text-[11px] font-semibold text-[#526487]">{statusLabel(item.status)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && total > 0 && <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={(next) => { setPage(next); setSelected(null); }} />}

      {selected && (
        <section className="space-y-4 rounded-2xl border border-[#DCE4F3] bg-white p-5" aria-labelledby="feedback-detail-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="feedback-detail-title" className="text-base font-bold text-[#14244B]">{t("admin.feedback.detailTitle")}</h2>
              <p className="mt-1 text-xs text-[#607096]">{contextLabel(selected.context_type)} · {formatDate(selected.created_at, lang)}</p>
            </div>
            <div className="flex items-center gap-2">
              <select value={nextStatus} onChange={(event) => setNextStatus(event.target.value as SystemFeedbackStatus)} className="h-9 rounded-xl border border-[#DCE4F3] bg-white px-3 text-xs font-semibold text-[#14244B]">
                {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
              </select>
              <button type="button" onClick={() => void saveStatus()} disabled={saving || nextStatus === selected.status} className="h-9 rounded-xl bg-[#204195] px-3 text-xs font-bold text-white hover:bg-[#183275] disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? t("admin.feedback.saving") : t("admin.feedback.saveStatus")}
              </button>
            </div>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#607096]">{t("admin.feedback.user")}</dt>
              <dd className="mt-1">
                <Link href={detailLink(`/admin/users/${encodeURIComponent(selected.user_id)}`)} className="font-semibold text-[#204195] hover:underline">
                  {selected.user_name || selected.user_email || selected.user_id}
                </Link>
                {selected.user_email && <span className="mt-0.5 block text-xs text-[#607096]">{selected.user_email}</span>}
                <span className="mt-0.5 block break-all font-mono text-[10px] text-[#8A98B8]">{selected.user_id}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#607096]">{t("admin.feedback.contextId")}</dt>
              <dd className="mt-1">
                {selected.context_url ? (
                  <Link href={detailLink(selected.context_url)} className="font-semibold text-[#204195] hover:underline">{contextTitle(selected)}</Link>
                ) : <span className="font-semibold text-[#14244B]">{contextTitle(selected)}</span>}
                {selected.context_id && <span className="mt-0.5 block break-all font-mono text-[10px] text-[#8A98B8]">{selected.context_id}</span>}
              </dd>
            </div>
            <div><dt className="text-xs text-[#607096]">{t("admin.feedback.rating")}</dt><dd className="mt-1 text-[#14244B]">{ratingLabel(selected.rating)}</dd></div>
            <div><dt className="text-xs text-[#607096]">{t("admin.feedback.category")}</dt><dd className="mt-1 text-[#14244B]">{selected.category ? t(`admin.feedback.category.${selected.category}`) : "—"}</dd></div>
          </dl>
          <div><h3 className="text-xs font-semibold text-[#607096]">{t("admin.feedback.comment")}</h3><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#14244B]">{selected.comment || "—"}</p></div>
          {Object.keys(selected.context_snapshot || {}).length > 0 && (
            <div><h3 className="text-xs font-semibold text-[#607096]">{t("admin.feedback.metadata")}</h3><pre className="mt-1 overflow-x-auto rounded-xl bg-[#F8FAFC] p-3 text-xs text-[#33415C]">{JSON.stringify(selected.context_snapshot, null, 2)}</pre></div>
          )}
        </section>
      )}
    </div>
  );
}
