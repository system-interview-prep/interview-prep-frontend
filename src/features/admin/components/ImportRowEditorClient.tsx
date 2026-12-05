"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@components/shared/ConfirmDialog";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { useAdminBasePath } from "@features/admin/useAdminBasePath";
import AdminPageHeader from "./primitives/AdminPageHeader";
import AdminStatusBadge from "./primitives/AdminStatusBadge";
import AdminEmptyState from "./primitives/AdminEmptyState";
import ConceptPicker from "./ConceptPicker";
import DifficultyHint from "./DifficultyHint";
import { DIFFICULTY_BANDS, QUESTION_TYPES, questionBankApi, type ImportRow, type ImportRowPatch, type ImportSummary } from "@features/admin/services/questionBank.service";
import { taxonomyApi, type TaxonomyConcept } from "@features/admin/services/taxonomy.service";

// Mirrors Core import_parser.CATALOG_COLUMNS: the primary concept may be a competency or a skill.
const PRIMARY_KINDS = ["competency", "skill"];
const SKILL_KINDS = ["skill"];
const SUPPORTING_KINDS = ["competency"];
const ROLE_KINDS = ["job_role", "competency"];

type Point = { stable_key?: string; description: string; importance: "CORE" | "BONUS" };
type Form = {
  canonicalText: string; objective: string; questionType: string; difficultyBand: string;
  thinking: string; soft: string; hard: string;
  primary: string; skills: string[]; supporting: string[]; roles: string[];
  points: Point[];
};

const asList = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const asText = (value: unknown): string => (value === null || value === undefined ? "" : String(value));

function formOf(row: ImportRow): Form {
  const p = row.payload;
  return {
    canonicalText: asText(p.canonical_text), objective: asText(p.objective),
    questionType: asText(p.question_type) || "technical", difficultyBand: asText(p.difficulty_band) || "intermediate",
    thinking: asText(p.thinking_seconds), soft: asText(p.soft_answer_seconds), hard: asText(p.hard_answer_seconds),
    primary: asText(p.primary_competency_id), skills: asList<string>(p.skill_ids), supporting: asList<string>(p.supporting_competency_ids), roles: asList<string>(p.target_role_ids),
    points: asList<{ stable_key?: string; description?: string; text?: string; importance?: string }>(p.expected_points).map((item) => ({ stable_key: item.stable_key, description: item.description || item.text || "", importance: item.importance === "BONUS" ? "BONUS" : "CORE" })),
  };
}

/** Edit one staged import row (before commit): the fields Core lets the expert change. */
export default function ImportRowEditorClient({ importId, rowId }: { importId: string; rowId: string }) {
  const { t } = useLanguage();
  const basePath = useAdminBasePath();
  const router = useRouter();
  const enumLabel = (key: string, fallback: string) => { const text = t(key); return text && text !== key ? text : fallback; };
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [row, setRow] = useState<ImportRow | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [concepts, setConcepts] = useState<TaxonomyConcept[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState("loading");
    Promise.all([questionBankApi.getImport(importId), questionBankApi.getImportRow(importId, rowId), taxonomyApi.activeCached()])
      .then(([importRes, rowRes, taxonomyRes]) => {
        if (cancelled) return;
        setSummary(importRes.data); setRow(rowRes.data); setForm(formOf(rowRes.data));
        setConcepts(taxonomyRes.data.concepts.filter((concept) => concept.is_active));
        setState("ready");
      })
      .catch(() => { if (!cancelled) setState("error"); });
    return () => { cancelled = true; };
  }, [importId, rowId]);

  const pools = useMemo(() => {
    const ofKinds = (kinds: string[]) => concepts.filter((concept) => kinds.includes(concept.kind)).sort((a, b) => a.label.localeCompare(b.label, "vi"));
    return { primary: ofKinds(PRIMARY_KINDS), skills: ofKinds(SKILL_KINDS), supporting: ofKinds(SUPPORTING_KINDS), roles: ofKinds(ROLE_KINDS) };
  }, [concepts]);

  const editable = summary?.status === "READY_FOR_REVIEW";
  const backQuery = useSearchParams();
  const importHref = `${basePath}/question-bank/import?importId=${encodeURIComponent(importId)}${backQuery.get("page") ? `&page=${encodeURIComponent(backQuery.get("page") as string)}` : ""}${backQuery.get("errors") === "1" ? "&errors=1" : ""}`;
  const update = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => (current ? { ...current, [key]: value } : current));
  const updatePoint = (index: number, patch: Partial<Point>) => setForm((current) => current ? { ...current, points: current.points.map((point, i) => (i === index ? { ...point, ...patch } : point)) } : current);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!form || !editable) return;
    const seconds = (raw: string) => (raw.trim() === "" ? undefined : Number(raw));
    const payload: ImportRowPatch = {
      canonical_text: form.canonicalText, objective: form.objective,
      question_type: form.questionType, difficulty_band: form.difficultyBand,
      primary_competency_id: form.primary, skill_ids: form.skills, supporting_competency_ids: form.supporting, target_role_ids: form.roles,
      expected_points: form.points.filter((point) => point.description.trim()).map((point, index) => ({ stable_key: point.stable_key || `point-${index + 1}`, description: point.description.trim(), importance: point.importance })),
    };
    const thinking = seconds(form.thinking); const soft = seconds(form.soft); const hard = seconds(form.hard);
    if (thinking !== undefined) payload.thinking_seconds = thinking;
    if (soft !== undefined) payload.soft_answer_seconds = soft;
    if (hard !== undefined) payload.hard_answer_seconds = hard;
    setSaving(true); setMessage(null);
    try {
      const { data } = await questionBankApi.patchImportRow(importId, rowId, payload);
      setRow(data); setForm(formOf(data));
      setMessage(data.errors.length > 0
        ? { tone: "error", text: fmt(t("fixAdmin.qbImport.edit.savedWithErrors"), { n: data.errors.length }) }
        : { tone: "info", text: t("fixAdmin.qbImport.edit.saved") });
    } catch (error: unknown) {
      const body = (error as { response?: { data?: { detail?: unknown; message?: string } } }).response?.data;
      setMessage({ tone: "error", text: (typeof body?.detail === "string" ? body.detail : body?.message) || t("fixAdmin.qbImport.edit.saveFailed") });
    } finally { setSaving(false); }
  }

  async function remove() {
    if (!editable) return;
    setDeleting(true); setMessage(null);
    try {
      await questionBankApi.deleteImportRow(importId, rowId);
      router.push(importHref);
    } catch (error: unknown) {
      const body = (error as { response?: { data?: { detail?: unknown; message?: string } } }).response?.data;
      setMessage({ tone: "error", text: (typeof body?.detail === "string" ? body.detail : body?.message) || t("fixAdmin.qbImport.edit.deleteFailed") });
      setDeleting(false); setConfirmDelete(false);
    }
  }

  const rowStatus = (value: string) => enumLabel(`fixAdmin.qbImport.rowStatus.${value}`, value);
  const errorText = (item: { field: string; code: string }) => `${item.field}: ${enumLabel(`fixAdmin.qbImport.errCode.${item.code}`, item.code)}`;
  const typeLabel = (value: string) => enumLabel(`fixAdmin.ops.qb.author.type.${value}`, value);
  const difficultyLabel = (value: string) => enumLabel(`fixAdmin.ops.qb.author.difficulty.${value}`, value);
  const input = "mt-1 w-full min-w-0 rounded-xl border border-[#DCE4F3] p-2 text-sm font-normal disabled:bg-[#F8FAFC]";
  const label = "block min-w-0 text-xs font-semibold text-[#14244B]";

  const header = <AdminPageHeader
    title={row ? `${t("fixAdmin.qbImport.colRow")} ${row.rowNumber} · ${asText(row.payload.stable_key)}` : t("fixAdmin.qbImport.edit.title")}
    description={t(editable ? "fixAdmin.qbImport.edit.subtitle" : "fixAdmin.qbImport.edit.readOnly")}
    breadcrumbs={[{ label: "Quản trị", href: `${basePath}/dashboard` }, { label: t("fixAdmin.qd.bankCrumb"), href: `${basePath}/question-bank` }, { label: t("fixAdmin.qbImport.title"), href: importHref }, { label: t("fixAdmin.qbImport.edit.crumb") }]}
    statusBadge={row ? <AdminStatusBadge status={row.status === "ERROR" ? "error" : row.status === "VALID" ? "success" : "info"} label={rowStatus(row.status)} /> : undefined}
  />;

  if (state === "loading") return <div className="space-y-6">{header}<div className="h-80 animate-pulse rounded-2xl border border-[#DCE4F3] bg-white motion-reduce:animate-none" role="status"><span className="sr-only">{t("admin.common.loading")}</span></div></div>;
  if (state === "error" || !row || !form) return <div className="space-y-6">{header}<AdminEmptyState variant="error" title={t("fixAdmin.qbImport.edit.loadError")} description="" /></div>;

  const rubric = asList<{ name?: string; stableKey?: string; weight?: string | number }>(row.payload.rubric_criteria);
  return <div className="space-y-6">
    {header}
    {message && <p role={message.tone === "error" ? "alert" : "status"} className={`rounded-xl p-3 text-sm [overflow-wrap:anywhere] ${message.tone === "error" ? "bg-[#FFF8F8] text-[#B42323]" : "bg-[#EEF2FD] text-[#14244B]"}`}>{message.text}</p>}
    {row.errors.length > 0 && <ul role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{row.errors.map((item, index) => <li key={index}>{errorText(item)}</li>)}</ul>}
    <form onSubmit={save} className="space-y-5 rounded-2xl border border-[#DCE4F3] bg-white p-4 sm:p-6">
      <fieldset disabled={!editable || saving} className="space-y-5">
        <label className={label}>{t("fixAdmin.ops.qb.author.canonicalText")}<textarea className={input} rows={3} value={form.canonicalText} onChange={(e) => update("canonicalText", e.target.value)} /></label>
        <label className={label}>{t("fixAdmin.ops.qb.author.objective")}<textarea className={input} rows={2} value={form.objective} onChange={(e) => update("objective", e.target.value)} /></label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><ConceptPicker mode="single" label={t("fixAdmin.ops.qb.author.primary")} concepts={pools.primary} value={form.primary} onChange={(v) => update("primary", v)} disabled={!editable || saving} /></div>
          <ConceptPicker mode="multi" label={t("fixAdmin.ops.qb.author.skills")} concepts={pools.skills} value={form.skills} onChange={(v) => update("skills", v)} disabled={!editable || saving} />
          <ConceptPicker mode="multi" label={t("fixAdmin.ops.qb.author.roles")} concepts={pools.roles} value={form.roles} onChange={(v) => update("roles", v)} disabled={!editable || saving} />
          <div className="sm:col-span-2"><ConceptPicker mode="multi" label={t("fixAdmin.qbImport.detail.supporting")} concepts={pools.supporting} value={form.supporting} onChange={(v) => update("supporting", v)} disabled={!editable || saving} /></div>
          <label className={label}>{t("fixAdmin.ops.qb.author.questionType")}<select className={`${input} bg-white`} value={form.questionType} onChange={(e) => update("questionType", e.target.value)}>{QUESTION_TYPES.map((option) => <option key={option} value={option}>{typeLabel(option)}</option>)}</select></label>
          <label className={label}>{t("fixAdmin.ops.qb.author.difficulty")}<select className={`${input} bg-white`} value={form.difficultyBand} onChange={(e) => update("difficultyBand", e.target.value)}>{DIFFICULTY_BANDS.map((option) => <option key={option} value={option}>{difficultyLabel(option)}</option>)}</select></label>
          <div className="sm:col-span-2"><DifficultyHint band={form.difficultyBand} /></div>
          <label className={label}>{t("fixAdmin.ops.qb.author.thinking")}<input className={input} type="number" min={0} value={form.thinking} onChange={(e) => update("thinking", e.target.value)} /></label>
          <label className={label}>{t("fixAdmin.ops.qb.author.soft")}<input className={input} type="number" min={1} value={form.soft} onChange={(e) => update("soft", e.target.value)} /></label>
          <label className={label}>{t("fixAdmin.ops.qb.author.hard")}<input className={input} type="number" min={1} value={form.hard} onChange={(e) => update("hard", e.target.value)} /></label>
        </div>
        <div>
          <div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-[#14244B]">{t("fixAdmin.qbImport.detail.points")} ({form.points.length})</h3>
            <button type="button" onClick={() => update("points", [...form.points, { description: "", importance: "CORE" }])} className="rounded-lg border border-[#DCE4F3] px-2.5 py-1 text-xs font-semibold text-[#14244B]">{t("fixAdmin.qbImport.edit.addPoint")}</button></div>
          <ul className="mt-2 space-y-2">{form.points.map((point, index) => <li key={index} className="flex gap-2">
            <select aria-label={t("fixAdmin.qbImport.edit.pointImportance")} className="h-9 shrink-0 rounded-xl border border-[#DCE4F3] bg-white px-2 text-xs" value={point.importance} onChange={(e) => updatePoint(index, { importance: e.target.value as Point["importance"] })}><option value="CORE">CORE</option><option value="BONUS">BONUS</option></select>
            <input aria-label={`${t("fixAdmin.qbImport.detail.points")} ${index + 1}`} className="h-9 min-w-0 flex-1 rounded-xl border border-[#DCE4F3] px-2 text-sm" value={point.description} onChange={(e) => updatePoint(index, { description: e.target.value })} />
            <button type="button" aria-label={t("fixAdmin.qbImport.edit.removePoint")} onClick={() => update("points", form.points.filter((_, i) => i !== index))} className="h-9 shrink-0 rounded-xl border border-[#F3C4C4] px-2.5 text-xs font-semibold text-[#B42323]">×</button>
          </li>)}</ul>
        </div>
      </fieldset>
      <dl className="grid gap-3 rounded-xl bg-[#F8FAFC] p-3 text-xs text-[#33446B] sm:grid-cols-3">
        <div><dt className="font-bold uppercase text-[#607096]">{t("fixAdmin.ops.qb.author.stableKey")}</dt><dd className="font-mono [overflow-wrap:anywhere]">{asText(row.payload.stable_key)}</dd></div>
        <div><dt className="font-bold uppercase text-[#607096]">{t("fixAdmin.qbImport.detail.locale")} · {t("fixAdmin.qbImport.detail.taxonomyVersion")}</dt><dd>{asText(row.payload.canonical_locale)} · {asText(row.payload.taxonomy_version)}</dd></div>
        <div><dt className="font-bold uppercase text-[#607096]">{t("fixAdmin.qbImport.detail.rubric")}</dt><dd>{rubric.length > 0 ? rubric.map((c) => `${c.name || c.stableKey}${c.weight !== undefined ? ` (${asText(c.weight)})` : ""}`).join(", ") : asText(row.payload.rubric_key) || "—"}</dd></div>
      </dl>
      <p className="text-xs text-[#607096]">{t("fixAdmin.qbImport.edit.fixedHint")}</p>
      <div className="flex flex-wrap items-center gap-3">
        {editable && <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#204195] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}{saving ? t("fixAdmin.qbImport.edit.saving") : t("fixAdmin.qbImport.edit.save")}</button>}
        <Link href={importHref} className="rounded-xl border border-[#DCE4F3] px-4 py-2 text-sm font-semibold text-[#14244B]">{t("fixAdmin.qbImport.edit.backToImport")}</Link>
        {row.questionId && <Link href={`${basePath}/question-bank/${row.questionId}`} className="text-sm font-semibold text-[#204195] underline">{t("fixAdmin.qbImport.openQuestion")}</Link>}
        {editable && <button type="button" onClick={() => setConfirmDelete(true)} disabled={saving || deleting} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-[#F3C4C4] bg-[#FFF8F8] px-4 py-2 text-sm font-semibold text-[#B42323] hover:bg-[#FDECEC] disabled:opacity-60"><Trash2 className="size-4" aria-hidden="true" />{t("fixAdmin.qbImport.edit.delete")}</button>}
      </div>
    </form>
    <ConfirmDialog
      open={confirmDelete}
      title={t("fixAdmin.qbImport.edit.deleteTitle")}
      body={fmt(t("fixAdmin.qbImport.edit.deleteBody"), { key: asText(row.payload.stable_key) })}
      confirmLabel={t("fixAdmin.qbImport.edit.deleteConfirm")}
      cancelLabel={t("fixAdmin.taxonomy.cancel")}
      tone="danger"
      busy={deleting}
      onConfirm={() => void remove()}
      onCancel={() => setConfirmDelete(false)}
    />
  </div>;
}
