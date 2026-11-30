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
import { questionBankApi, type ImportCommitResponse, type ImportRow, type ImportSummary } from "@features/admin/services/questionBank.service";

const ROW_PAGE_SIZE = 20;

/**
 * Row list after a commit: a row that went live shows ACTIVE, one created as a
 * draft (missing rubric or publish requirements) shows DRAFT_CREATED with the
 * reason, both with a link to the question.
 */
export function rowsAfterCommit(rows: ImportRow[], commit: ImportCommitResponse): ImportRow[] {
  const byRow = new Map(commit.created.map((item) => [item.rowId, item]));
  return rows.map((row) => {
    const created = byRow.get(row.rowId);
    if (!created) return row;
    const live = created.status === "APPROVED" || created.status === "CALIBRATED";
    return { ...row, status: live ? "ACTIVE" : "DRAFT_CREATED", warnings: created.warnings, questionId: created.questionId };
  });
}

export default function QuestionImportClient() {
  const { t } = useLanguage();
  const basePath = useAdminBasePath();
  const router = useRouter();
  const importIdParam = useSearchParams().get("importId");
  const enumLabel = (key: string, fallback: string) => { const text = t(key); return text && text !== key ? text : fallback; };
  const [rowPage, setRowPage] = useState(1);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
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

  useEffect(() => {
    if (!importIdParam || importIdParam === summary?.importId) return;
    let cancelled = false;
    Promise.all([questionBankApi.getImport(importIdParam), questionBankApi.getImportRows(importIdParam)])
      .then(([summaryRes, rowsRes]) => { if (!cancelled) { setSummary(summaryRes.data); setRows(rowsRes.data.items); } })
      .catch(() => { if (!cancelled) setMessage(t("fixAdmin.qbImport.loadFailed")); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [importIdParam]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const input = event.target;
    try { const { data } = await questionBankApi.uploadImport(file); setSummary(data); const response = await questionBankApi.getImportRows(data.importId); setRows(response.data.items); setRowPage(1); setMessage(t("fixAdmin.qbImport.parsed")); router.replace(`${basePath}/question-bank/import?importId=${encodeURIComponent(data.importId)}`); }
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
      setSummary((current) => current ? { ...current, status: data.status } : current);
      setRows((current) => rowsAfterCommit(current, data));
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
  const rowHref = (row: ImportRow) => `${basePath}/question-bank/import/${encodeURIComponent(summary?.importId ?? "")}/rows/${encodeURIComponent(row.rowId)}`;
  const errorCount = rows.filter((row) => row.status === "ERROR").length;
  const visibleRows = onlyErrors ? rows.filter((row) => row.status === "ERROR") : rows;
  const pagedRows = visibleRows.slice((rowPage - 1) * ROW_PAGE_SIZE, rowPage * ROW_PAGE_SIZE);
  const toggleErrors = () => { setOnlyErrors((v) => !v); setRowPage(1); };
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
          {errorCount > 0 && <button type="button" onClick={toggleErrors} aria-pressed={onlyErrors} className={`rounded-full border px-3 py-1 text-xs font-semibold ${onlyErrors ? "border-red-300 bg-red-50 text-red-700" : "border-[#F3C4C4] bg-white text-[#B42323] hover:bg-[#FFF8F8]"}`}>{onlyErrors ? t("fixAdmin.qbImport.showAll") : fmt(t("fixAdmin.qbImport.showErrors"), { n: errorCount })}</button>}
        </div>
        {summary.status !== "COMMITTED" && <button type="button" onClick={commit} disabled={committing || summary.errorRows > 0} className="shrink-0 self-start rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 sm:self-auto">{committing ? t("fixAdmin.qbImport.committing") : t("fixAdmin.qbImport.commit")}</button>}
      </div>
      <div className="overflow-x-auto border-t border-[#EAEFF8]">
        <table className="w-full min-w-[900px] text-left text-xs">
          <thead><tr className="bg-[#F8FAFC] text-[11px] font-bold uppercase text-[#607096]"><th className="px-4 py-3">{t("fixAdmin.qbImport.colRow")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colStableKey")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colQuestion")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colStatus")}</th><th className="px-4 py-3">{t("fixAdmin.qbImport.colErrors")}</th></tr></thead>
          <tbody className="divide-y divide-[#EAEFF8]">{pagedRows.map((row) => <tr key={row.rowId} className="align-top text-[#14244B]">
            <td className="px-4 py-3 tabular-nums">{row.rowNumber}</td>
            <td className="max-w-[260px] px-4 py-3 font-mono [overflow-wrap:anywhere]">
              {row.questionId
                ? <Link href={`${basePath}/question-bank/${row.questionId}`} className="font-semibold text-[#204195] hover:underline" title={t("fixAdmin.qbImport.openQuestion")}>{String(row.payload.stable_key || "—")}</Link>
                : <Link href={rowHref(row)} className="font-semibold text-[#204195] hover:underline" title={t("fixAdmin.qbImport.viewDetail")}>{String(row.payload.stable_key || "—")}</Link>}
            </td>
            <td className="max-w-[420px] px-4 py-3">
              <Link href={row.questionId ? `${basePath}/question-bank/${row.questionId}` : rowHref(row)} title={t("fixAdmin.qbImport.viewDetail")} className="line-clamp-2 text-[#14244B] hover:text-[#204195] hover:underline [overflow-wrap:anywhere]">{String(row.payload.canonical_text || "—")}</Link>
            </td>
            <td className="whitespace-nowrap px-4 py-3"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusTone(row.status)}`}>{rowStatus(row.status)}</span></td>
            <td className="px-4 py-3 break-words [overflow-wrap:anywhere]">
              {row.errors.length > 0 && <span className="text-red-700">{row.errors.map(errorText).join("; ")}</span>}
              {row.errors.length === 0 && (row.warnings?.length ?? 0) > 0 && <span className="text-amber-800">{row.warnings.map(warningText).join("; ")}</span>}
              {row.errors.length === 0 && (row.warnings?.length ?? 0) === 0 && "—"}
            </td>
          </tr>)}</tbody>
        </table>
      </div>
      {visibleRows.length > ROW_PAGE_SIZE && <div className="border-t border-[#EAEFF8] bg-[#F8FAFC] px-4 py-3 sm:px-6"><Pagination page={rowPage} pageSize={ROW_PAGE_SIZE} total={visibleRows.length} onPageChange={setRowPage} /></div>}
    </div>}
  </div>;
}
