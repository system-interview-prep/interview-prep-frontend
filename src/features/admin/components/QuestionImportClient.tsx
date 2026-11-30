"use client";

import { ChangeEvent, useState } from "react";
import Link from "next/link";
import { Pagination } from "@components/shared/Pagination";
import AdminPageHeader from "@features/admin/components/primitives/AdminPageHeader";
import AdminStatusBadge from "@features/admin/components/primitives/AdminStatusBadge";
import AdminModal from "@features/admin/components/primitives/AdminModal";
import { useAdminBasePath } from "@features/admin/useAdminBasePath";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { questionBankApi, type ImportCommitResponse, type ImportRow, type ImportSummary } from "@features/admin/services/questionBank.service";

const ROW_PAGE_SIZE = 20;

type Point = { description?: string; text?: string; importance?: string };
type Criterion = { name?: string; stableKey?: string; weight?: string | number; description?: string };

const asList = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const asText = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

/** What one parsed row will become, read from the normalized payload the server kept. */
function ImportRowDetail({ row, t }: { row: ImportRow; t: (key: string) => string }) {
  const p = row.payload;
  const points = asList<Point>(p.expected_points);
  const criteria = asList<Criterion>(p.rubric_criteria);
  const ids = (key: string) => asList<string>(p[key]).join(", ");
  const field = (label: string, value: string) => value ? <div className="min-w-0"><dt className="text-[11px] font-bold uppercase text-[#607096]">{label}</dt><dd className="mt-0.5 text-sm text-[#14244B] [overflow-wrap:anywhere]">{value}</dd></div> : null;
  return <div className="space-y-4 text-sm">
    <p className="rounded-xl bg-[#F8FAFC] p-3 text-base font-semibold text-[#14244B] [overflow-wrap:anywhere]">{asText(p.canonical_text)}</p>
    {asText(p.objective) && <p className="text-[#33446B] [overflow-wrap:anywhere]"><span className="font-semibold">{t("fixAdmin.qbImport.detail.objective")}:</span> {asText(p.objective)}</p>}
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {field(t("fixAdmin.qbImport.detail.type"), asText(p.question_type))}
      {field(t("fixAdmin.qbImport.detail.difficulty"), asText(p.difficulty_band))}
      {field(t("fixAdmin.qbImport.detail.locale"), asText(p.canonical_locale))}
      {field(t("fixAdmin.qbImport.detail.seconds"), [p.thinking_seconds, p.soft_answer_seconds, p.hard_answer_seconds].map(asText).filter(Boolean).join(" / "))}
      {field(t("fixAdmin.qbImport.detail.competency"), asText(p.primary_competency_id))}
      {field(t("fixAdmin.qbImport.detail.skills"), ids("skill_ids"))}
      {field(t("fixAdmin.qbImport.detail.supporting"), ids("supporting_competency_ids"))}
      {field(t("fixAdmin.qbImport.detail.roles"), ids("target_role_ids"))}
      {field(t("fixAdmin.qbImport.detail.taxonomyVersion"), asText(p.taxonomy_version))}
    </dl>
    {points.length > 0 && <div>
      <h3 className="text-[11px] font-bold uppercase text-[#607096]">{t("fixAdmin.qbImport.detail.points")} ({points.length})</h3>
      <ul className="mt-1 space-y-1">{points.map((point, index) => <li key={index} className="flex gap-2 [overflow-wrap:anywhere]"><span className={`shrink-0 rounded-full px-2 text-[11px] font-semibold ${point.importance === "BONUS" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>{point.importance || "CORE"}</span><span>{point.description || point.text}</span></li>)}</ul>
    </div>}
    {criteria.length > 0 && <div>
      <h3 className="text-[11px] font-bold uppercase text-[#607096]">{t("fixAdmin.qbImport.detail.rubric")} ({criteria.length})</h3>
      <ul className="mt-1 space-y-1">{criteria.map((c, index) => <li key={index} className="[overflow-wrap:anywhere]"><span className="font-semibold">{c.name || c.stableKey}</span>{c.weight !== undefined && <span className="text-[#607096]"> · {asText(c.weight)}</span>}{c.description && <span className="text-[#33446B]"> — {c.description}</span>}</li>)}</ul>
    </div>}
    {asText(p.rubric_key) && !criteria.length && <p className="text-[#33446B]"><span className="font-semibold">{t("fixAdmin.qbImport.detail.rubric")}:</span> {asText(p.rubric_key)}</p>}
    {asList<string>(p.source_refs).length > 0 && <p className="text-xs text-[#607096] [overflow-wrap:anywhere]">{t("fixAdmin.qbImport.detail.sources")}: {asList<string>(p.source_refs).join(", ")}</p>}
    {row.errors.length > 0 && <ul className="rounded-xl border border-red-100 bg-red-50 p-3 text-red-700">{row.errors.map((e, i) => <li key={i}>{e.field}: {e.code}</li>)}</ul>}
  </div>;
}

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
  const enumLabel = (key: string, fallback: string) => { const text = t(key); return text && text !== key ? text : fallback; };
  const [rowPage, setRowPage] = useState(1);
  const [detailRow, setDetailRow] = useState<ImportRow | null>(null);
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

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; if (!file) return;
    const input = event.target;
    try { const { data } = await questionBankApi.uploadImport(file); setSummary(data); const response = await questionBankApi.getImportRows(data.importId); setRows(response.data.items); setRowPage(1); setMessage(t("fixAdmin.qbImport.parsed")); }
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
  const pagedRows = rows.slice((rowPage - 1) * ROW_PAGE_SIZE, rowPage * ROW_PAGE_SIZE);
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
        <p className="min-w-0 text-sm font-bold text-[#14244B]">{fmt(t("fixAdmin.qbImport.summary"), { valid: summary.validRows, errors: summary.errorRows, total: summary.totalRows })}</p>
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
                : String(row.payload.stable_key || "—")}
            </td>
            <td className="max-w-[420px] px-4 py-3">
              <button type="button" onClick={() => setDetailRow(row)} title={t("fixAdmin.qbImport.viewDetail")} className="line-clamp-2 text-left text-[#14244B] hover:text-[#204195] hover:underline [overflow-wrap:anywhere]">{String(row.payload.canonical_text || "—")}</button>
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
      {rows.length > ROW_PAGE_SIZE && <div className="border-t border-[#EAEFF8] bg-[#F8FAFC] px-4 py-3 sm:px-6"><Pagination page={rowPage} pageSize={ROW_PAGE_SIZE} total={rows.length} onPageChange={setRowPage} /></div>}
    </div>}
    <AdminModal
      open={detailRow !== null}
      onClose={() => setDetailRow(null)}
      size="lg"
      title={detailRow ? `${t("fixAdmin.qbImport.colRow")} ${detailRow.rowNumber} · ${String(detailRow.payload.stable_key || "")}` : ""}
      description={detailRow ? rowStatus(detailRow.status) : undefined}
      closeLabel={t("fixAdmin.qbImport.back")}
      footer={detailRow?.questionId ? <Link href={`${basePath}/question-bank/${detailRow.questionId}`} className="rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white">{t("fixAdmin.qbImport.openQuestion")}</Link> : undefined}
    >
      {detailRow && <ImportRowDetail row={detailRow} t={t} />}
    </AdminModal>
  </div>;
}
