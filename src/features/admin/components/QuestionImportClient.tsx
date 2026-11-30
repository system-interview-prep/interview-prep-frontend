"use client";

import { ChangeEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Pagination } from "@components/shared/Pagination";
import AdminPageHeader from "@features/admin/components/primitives/AdminPageHeader";
import AdminStatusBadge from "@features/admin/components/primitives/AdminStatusBadge";
import { useAdminBasePath } from "@features/admin/useAdminBasePath";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { questionBankApi, type ImportRowListItem, type ImportSummary } from "@features/admin/services/questionBank.service";

const ROW_PAGE_SIZE = 20;

/**
 * How a committed row shows: live in the bank, or created as a draft because
 * it could not be published (the warning says why). Other statuses pass through.
 */
export function displayStatus(row: Pick<ImportRowListItem, "status" | "warnings">): string {
  if (row.status !== "COMMITTED") return row.status;
  return (row.warnings ?? []).some((warning) => warning.code === "not_published") ? "DRAFT_CREATED" : "ACTIVE";
}

export default function QuestionImportClient() {
  const { t } = useLanguage();
  const basePath = useAdminBasePath();
  const router = useRouter();
  const searchParams = useSearchParams();
  const importIdParam = searchParams.get("importId");
  // Page and filter live in the URL, so coming back from a row keeps the place.
  const rowPage = Math.max(1, Number(searchParams.get("page")) || 1);
  const onlyErrors = searchParams.get("errors") === "1";
  const enumLabel = (key: string, fallback: string) => { const text = t(key); return text && text !== key ? text : fallback; };
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [rows, setRows] = useState<ImportRowListItem[]>([]);
  const [rowsTotal, setRowsTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [rowsLoading, setRowsLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [templateFormat, setTemplateFormat] = useState<"csv" | "xlsx">("xlsx");
  const [downloading, setDownloading] = useState(false);
  const [committing, setCommitting] = useState(false);

  async function download() {
    setDownloading(true); setMessage("");
    try {
      const { data } = await questionBankApi.downloadImportTemplate(templateFormat);
      const url = URL.createObjectURL(data); const link = document.createElement("a");
      link.href = url; link.download = `question-bank-import-v1.${templateFormat}`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error: unknown) {
      const status = (error as { response?: { status?: number } }).response?.status;
      setMessage(status === 401 || status === 403 ? t("fixAdmin.qbImport.errForbidden") : status ? fmt(t("fixAdmin.qbImport.errHttp"), { status }) : t("fixAdmin.qbImport.errOffline"));
    } finally { setDownloading(false); }
  }

  const navigate = (next: { importId?: string; page?: number; errors?: boolean }) => {
    const params = new URLSearchParams();
    const importId = next.importId ?? importIdParam;
    if (!importId) return;
    params.set("importId", importId);
    const page = next.page ?? rowPage;
    if (page > 1) params.set("page", String(page));
    if (next.errors ?? onlyErrors) params.set("errors", "1");
    router.replace(`${basePath}/question-bank/import?${params.toString()}`);
  };

  // The summary follows the importId in the URL (upload, or coming back from a row).
  useEffect(() => {
    if (!importIdParam) { setSummary(null); setRows([]); setRowsTotal(0); setCounts({}); return; }
    if (importIdParam === summary?.importId) return;
    let cancelled = false;
    questionBankApi.getImport(importIdParam)
      .then(({ data }) => { if (!cancelled) setSummary(data); })
      .catch(() => { if (!cancelled) setMessage(t("fixAdmin.qbImport.loadFailed")); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importIdParam]);

  // One page of light rows per (import, page, filter); never the whole upload.
  useEffect(() => {
    if (!importIdParam) return;
    let cancelled = false;
    setRowsLoading(true);
    questionBankApi.getImportRows(importIdParam, { page: rowPage, pageSize: ROW_PAGE_SIZE, status: onlyErrors ? "ERROR" : undefined })
      .then(({ data }) => {
        if (cancelled) return;
        setRows(data.items); setRowsTotal(data.total); setCounts(data.counts);
        if (onlyErrors && (data.counts.ERROR ?? 0) === 0) navigate({ errors: false, page: 1 });
        else if (data.total > 0 && data.items.length === 0 && rowPage > 1) navigate({ page: Math.max(1, Math.ceil(data.total / ROW_PAGE_SIZE)) });
      })
      .catch(() => { if (!cancelled) setMessage(t("fixAdmin.qbImport.loadFailed")); })
      .finally(() => { if (!cancelled) setRowsLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importIdParam, rowPage, onlyErrors, summary?.status]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const input = event.target;
    try { const { data } = await questionBankApi.uploadImport(file); setSummary(data); setMessage(t("fixAdmin.qbImport.parsed")); navigate({ importId: data.importId, page: 1, errors: false }); }
    catch (error: unknown) { setMessage((error as { response?: { data?: { message?: string } } }).response?.data?.message || t("fixAdmin.qbImport.uploadFailed")); }
    finally { input.value = ""; }
  }

  async function commit() {
    if (!summary) return;
    setCommitting(true);
    setMessage("");
    try {
      const idempotencyKey = crypto.randomUUID();
      const { data } = await questionBankApi.commitImport(summary.importId, idempotencyKey);
      // The rows effect re-reads the page once the status changes.
      setSummary((current) => current ? { ...current, status: data.status } : current);
      const n = data.created?.length || 0;
      setMessage(fmt(t("fixAdmin.qbImport.committed"), { n, activated: data.activated ?? 0, drafts: data.drafts ?? Math.max(0, n - (data.activated ?? 0)) }));
    } catch (error: unknown) {
      const body = (error as { response?: { data?: { message?: string; detail?: unknown } } }).response?.data;
      const detail = typeof body?.detail === "string" ? body.detail : (body?.detail as { message?: string } | undefined)?.message;
      setMessage(body?.message || detail || t("fixAdmin.qbImport.commitFailed"));
    } finally {
      setCommitting(false);
    }
  }

  const rowStatus = (value: string) => enumLabel(`fixAdmin.qbImport.rowStatus.${value}`, value);
  const errorText = (item: { field: string; code: string }) => `${item.field}: ${enumLabel(`fixAdmin.qbImport.errCode.${item.code}`, item.code)}`;
  const warningText = (item: { field: string; code: string; detail?: string }) => `${enumLabel(`fixAdmin.qbImport.warnCode.${item.code}`, item.code)}${item.detail ? `: ${item.detail}` : ""}`;
  const rowHref = (row: ImportRowListItem) => `${basePath}/question-bank/import/${encodeURIComponent(summary?.importId ?? "")}/rows/${encodeURIComponent(row.rowId)}?page=${rowPage}${onlyErrors ? "&errors=1" : ""}`;
  const errorCount = counts.ERROR ?? 0;
  const toggleErrors = () => navigate({ errors: !onlyErrors, page: 1 });
  const statusTone = (status: string) =>
    status === "ERROR" ? "bg-red-50 text-red-700"
      : status === "VALID" || status === "ACTIVE" ? "bg-emerald-50 text-emerald-700"
        : status === "DRAFT_CREATED" ? "bg-amber-50 text-amber-800"
          : "bg-[#F1F5F9] text-[#475569]";

  return <div className="space-y-6">
    <AdminPageHeader
      title={t("fixAdmin.qbImport.title")}
      description={t("fixAdmin.qbImport.subtitle")}
      breadcrumbs={[{ label: "Quản trị", href: `${basePath}/dashboard` }, { label: t("fixAdmin.qd.bankCrumb"), href: `${basePath}/question-bank` }, { label: t("fixAdmin.qbImport.title") }]}
      statusBadge={summary ? <AdminStatusBadge status={summary.status === "COMMITTED" ? "success" : "info"} label={enumLabel(`fixAdmin.qbImport.runStatus.${summary.status}`, summary.status)} /> : undefined}
    />
    <div className="rounded-2xl border border-[#DCE4F3] bg-white p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="qb-import-format">{t("fixAdmin.qbImport.formatLabel")}</label>
        <select id="qb-import-format" value={templateFormat} onChange={(event) => setTemplateFormat(event.target.value as "csv" | "xlsx")} className="rounded-xl border border-[#DCE4F3] bg-white px-3 py-2 text-sm"><option value="xlsx">Excel (XLSX)</option><option value="csv">CSV</option></select>
        <button type="button" onClick={download} disabled={downloading} className="rounded-xl border border-[#DCE4F3] px-4 py-2 text-sm font-semibold text-[#14244B] disabled:opacity-60">{downloading ? t("fixAdmin.qbImport.downloading") : t("fixAdmin.qbImport.downloadTemplate")}</button>
        <label className="cursor-pointer rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white">{t("fixAdmin.qbImport.choose")}<input className="hidden" type="file" accept=".csv,.xlsx" onChange={upload} /></label>
      </div>
      {message && <p role="status" className="mt-4 text-sm text-[#607096] break-words [overflow-wrap:anywhere]">{message}</p>}
    </div>
    {summary && <div className="overflow-hidden rounded-2xl border border-[#DCE4F3] bg-white">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <p className="min-w-0 text-sm font-bold text-[#14244B]">{fmt(t("fixAdmin.qbImport.summary"), { valid: summary.validRows, errors: summary.errorRows, total: summary.totalRows })}</p>
          {(errorCount > 0 || onlyErrors) && <button type="button" onClick={toggleErrors} aria-pressed={onlyErrors} className={`rounded-full border px-3 py-1 text-xs font-semibold ${onlyErrors ? "border-red-300 bg-red-50 text-red-700" : "border-[#F3C4C4] bg-white text-[#B42323] hover:bg-[#FFF8F8]"}`}>{onlyErrors ? t("fixAdmin.qbImport.showAll") : fmt(t("fixAdmin.qbImport.showErrors"), { n: errorCount })}</button>}
        </div>
        {summary.status !== "COMMITTED" && <button type="button" onClick={commit} disabled={committing || summary.errorRows > 0} className="shrink-0 self-start rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:self-auto">{committing ? t("fixAdmin.qbImport.committing") : t("fixAdmin.qbImport.commit")}</button>}
      </div>
      <div className="overflow-x-auto border-t border-[#EAEFF8]">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead><tr className="bg-[#F8FAFC] text-[11px] font-bold uppercase text-[#607096]"><th className="px-4 py-3">{t("fixAdmin.qbImport.colRow")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colStableKey")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colQuestion")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colStatus")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colErrors")}</th></tr></thead>
          <tbody className={`divide-y divide-[#EAEFF8] ${rowsLoading ? "opacity-60" : ""}`} aria-busy={rowsLoading}>{rows.map((row) => <tr key={row.rowId} className="align-top text-[#14244B]">
            <td className="px-4 py-3 tabular-nums">{row.rowNumber}</td>
            <td className="max-w-[260px] px-4 py-3 font-mono [overflow-wrap:anywhere]">
              {row.questionId
                ? <Link href={`${basePath}/question-bank/${row.questionId}`} className="font-semibold text-[#204195] hover:underline" title={t("fixAdmin.qbImport.openQuestion")}>{row.stableKey || "—"}</Link>
                : <Link href={rowHref(row)} className="font-semibold text-[#204195] hover:underline" title={t("fixAdmin.qbImport.viewDetail")}>{row.stableKey || "—"}</Link>}
            </td>
            <td className="max-w-[420px] px-4 py-3">
              <Link href={row.questionId ? `${basePath}/question-bank/${row.questionId}` : rowHref(row)} title={t("fixAdmin.qbImport.viewDetail")} className="line-clamp-2 text-[#14244B] hover:text-[#204195] hover:underline [overflow-wrap:anywhere]">{row.canonicalText || "—"}</Link>
            </td>
            <td className="whitespace-nowrap px-4 py-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusTone(displayStatus(row))}`}>{rowStatus(displayStatus(row))}</span></td>
            <td className="px-4 py-3 break-words [overflow-wrap:anywhere]">
              {row.errors.length > 0 && <span className="text-red-700">{row.errors.map(errorText).join("; ")}</span>}
              {row.errors.length === 0 && (row.warnings?.length ?? 0) > 0 && <span className="text-amber-800">{row.warnings.map(warningText).join("; ")}</span>}
              {row.errors.length === 0 && (row.warnings?.length ?? 0) === 0 && "—"}
            </td>
          </tr>)}</tbody>
        </table>
        {!rowsLoading && rows.length === 0 && <p className="px-4 py-6 text-center text-sm text-[#607096]">{t(onlyErrors ? "fixAdmin.qbImport.noErrorRows" : "fixAdmin.qbImport.noRows")}</p>}
      </div>
      {rowsTotal > ROW_PAGE_SIZE && <div className="border-t border-[#EAEFF8] bg-[#F8FAFC] px-4 py-3 sm:px-6"><Pagination page={rowPage} pageSize={ROW_PAGE_SIZE} total={rowsTotal} onPageChange={(page) => navigate({ page })} /></div>}
    </div>}
  </div>;
}
