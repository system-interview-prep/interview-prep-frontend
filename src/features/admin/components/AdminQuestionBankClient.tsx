"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChartColumn, Download, FileQuestion, Inbox, RotateCcw, Search, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { Pagination } from "@components/shared/Pagination";
import { DIFFICULTY_BANDS, QUESTION_TYPES, canEditBankContent, questionBankApi, type QuestionBankItem, type WorkBucket, type WorkSummary } from "@features/admin/services/questionBank.service";
import { taxonomyApi, type TaxonomyConcept } from "@features/admin/services/taxonomy.service";
import { useAdminBasePath } from "@features/admin/useAdminBasePath";
import ConfirmDialog from "@components/shared/ConfirmDialog";
import AdminEmptyState from "./primitives/AdminEmptyState";
import AdminMetricCard from "./primitives/AdminMetricCard";
import AdminPageHeader from "./primitives/AdminPageHeader";
import AdminStatusBadge from "./primitives/AdminStatusBadge";
import { questionBadge } from "./primitives/statusTone";

const PAGE_SIZE = 20;
const MIN_DISABLE_REASON = 5;

/** "Tất cả", the person's work buckets, the AI proposals, approved questions, the unverified queue, or retired questions. */
export type BankView = "all" | WorkBucket | "ai" | "initial" | "approved" | "retired";

export function viewParams(view: BankView): { mine?: WorkBucket; source?: "ai"; trust?: "initial"; sort?: "asked"; status?: string; retired?: boolean } {
  if (view === "all") return {};
  if (view === "ai") return { source: "ai" };
  if (view === "approved") return { status: "APPROVED" };
  if (view === "retired") return { retired: true };
  // The verification queue: what candidates are asked most comes first.
  if (view === "initial") return { trust: "initial", sort: "asked" };
  return { mine: view };
}

/**
 * Roles that may add questions or import a file: the interview expert only.
 * An ADMIN account reads the bank (Core refuses its content mutations), even
 * when it also holds QUESTION_AUTHOR.
 */
export function bankAbilities(roles: readonly string[]): { add: boolean; import: boolean } {
  const expert = canEditBankContent(roles);
  return { add: expert, import: expert };
}

type BulkAction = { kind: "retire" | "restore" | "disable"; ids: string[] } | null;

export default function AdminQuestionBankClient() {
  const { t } = useLanguage();
  const basePath = useAdminBasePath();
  /** Translated label for an enum value, or the raw value if no key exists yet. */
  const label = (group: string, value: string) => {
    const key = `fixAdmin.ops.qb.${group}.${value}`;
    const text = t(key);
    return text && text !== key ? text : value;
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [competencyFilter, setCompetencyFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [competencies, setCompetencies] = useState<TaxonomyConcept[]>([]);
  const [page, setPage] = useState(1);
  const [reloadToken, setReloadToken] = useState(0);
  const [questions, setQuestions] = useState<QuestionBankItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden">("loading");
  const [view, setView] = useState<BankView>("all");
  const [work, setWork] = useState<WorkSummary | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulk, setBulk] = useState<BulkAction>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  useEffect(() => {
    questionBankApi.workSummary().then(({ data }) => setWork(data)).catch(() => setWork(null));
  }, [reloadToken]);

  useEffect(() => {
    taxonomyApi.active().then(({ data }) => {
      setCompetencies(data.concepts
        .filter((concept) => concept.is_active && ["competency", "skill"].includes(concept.kind.toLowerCase()))
        .sort((a, b) => a.label.localeCompare(b.label, "vi")));
    }).catch(() => setCompetencies([]));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      try {
        setState("loading");
        const { data } = await questionBankApi.list({
          q: searchQuery || undefined,
          difficultyBand: difficultyFilter === "all" ? undefined : difficultyFilter,
          primaryCompetency: competencyFilter === "all" ? undefined : competencyFilter,
          questionType: typeFilter === "all" ? undefined : typeFilter as typeof QUESTION_TYPES[number],
          ...viewParams(view),
          page,
          pageSize: PAGE_SIZE,
        });
        setQuestions(data.items.slice(0, PAGE_SIZE)); setTotal(data.total); setState("ready");
      } catch (error: unknown) {
        setState((error as { response?: { status?: number } }).response?.status === 403 ? "forbidden" : "error");
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery, difficultyFilter, competencyFilter, typeFilter, view, page, reloadToken]);

  useEffect(() => { setSelectedIds(new Set()); }, [searchQuery, difficultyFilter, competencyFilter, typeFilter, view, page]);

  const pending = state === "loading";
  const roles = work?.roles ?? [];
  // Until the roles are known, show nothing that could be refused.
  const expert = work ? (work.canEditContent ?? canEditBankContent(roles)) : false;
  const admin = roles.some((role) => role.toUpperCase() === "ADMIN");
  const abilities = work ? bankAbilities(roles) : { add: false, import: false };
  const canExport = Boolean(work);
  const visibleIds = questions.map((question) => question.questionId);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const columnCount = canExport ? 7 : 6;
  const buckets = (Object.keys(work?.buckets ?? {}) as WorkBucket[]);
  const waiting = buckets.reduce((sum, bucket) => sum + (work?.buckets[bucket] ?? 0), 0);
  const views: { key: BankView; label: string; count?: number }[] = [
    { key: "all", label: t("admin.common.all") },
    ...buckets.map((bucket) => ({ key: bucket, label: t(`adminRoles.work.${bucket}`), count: work?.buckets[bucket] })),
    { key: "ai", label: t("adminRoles.work.ai"), count: work?.generatedInReview },
    { key: "approved", label: t("adminRoles.work.approved"), count: work?.approved },
    ...(expert ? [{ key: "initial" as const, label: t("adminRoles.work.initial"), count: work?.unverified }] : []),
    { key: "retired", label: t("adminRoles.work.retired"), count: work?.retired },
  ];
  const th = "px-4 py-4 first:pl-6 last:pr-6";
  const badge = (question: QuestionBankItem) => {
    const { tone, labelKey } = questionBadge(question.currentVersion.status, question.currentVersion.trust);
    return { tone, label: labelKey ? t(labelKey) : label("status", question.currentVersion.status) };
  };
  const toggleQuestion = (questionId: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(questionId)) next.delete(questionId);
    else next.add(questionId);
    return next;
  });
  const toggleVisibleQuestions = () => setSelectedIds((current) => {
    const next = new Set(current);
    if (allVisibleSelected) visibleIds.forEach((id) => next.delete(id));
    else visibleIds.forEach((id) => next.add(id));
    return next;
  });
  const exportSelected = () => {
    const selected = questions.filter((question) => selectedIds.has(question.questionId));
    if (selected.length === 0) return;
    const columns = ["stable_key", "version", "status", "provenance", "question", "locale", "type", "difficulty", "answer_seconds", "primary_competency", "target_roles", "skills"];
    const csvCell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = selected.map((question) => [
      question.stableKey,
      question.currentVersion.version,
      question.currentVersion.status,
      question.currentVersion.provenance ?? "",
      question.currentVersion.canonicalText,
      question.currentVersion.canonicalLocale,
      question.currentVersion.questionType,
      question.currentVersion.difficultyBand,
      question.currentVersion.softAnswerSeconds,
      question.taxonomy.primaryCompetency?.conceptId,
      question.taxonomy.roles.map((item) => item.conceptId).join("; "),
      question.taxonomy.skills.map((item) => item.conceptId).join("; "),
    ]);
    const csv = `﻿${[columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `question-bank-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setActionMessage(fmt(t("fixAdmin.ops.qb.exportSuccess"), { n: selected.length }));
  };
  const openBulk = (kind: NonNullable<BulkAction>["kind"]) => { setReason(""); setBulk({ kind, ids: Array.from(selectedIds) }); };
  const runBulk = async () => {
    if (!bulk?.ids.length) return;
    setBusy(true);
    setActionMessage(null);
    try {
      let n = 0;
      if (bulk.kind === "retire") n = (await questionBankApi.retire(bulk.ids, reason.trim() || undefined)).data.retiredCount;
      else if (bulk.kind === "restore") n = (await questionBankApi.restore(bulk.ids, reason.trim() || undefined)).data.restoredCount;
      else n = (await questionBankApi.emergencyDisable(bulk.ids, reason.trim())).data.disabledCount;
      setSelectedIds(new Set());
      setBulk(null);
      setPage(1);
      setActionMessage(fmt(t(bulk.kind === "retire" ? "fixAdmin.ops.qb.retireSuccess" : bulk.kind === "restore" ? "fixAdmin.ops.qb.restoreSuccess" : "fixAdmin.ops.qb.disableSuccess"), { n }));
      setReloadToken((value) => value + 1);
    } catch {
      setActionMessage(t(bulk.kind === "retire" ? "fixAdmin.ops.qb.retireFailed" : bulk.kind === "restore" ? "fixAdmin.ops.qb.restoreFailed" : "fixAdmin.ops.qb.disableFailed"));
    } finally {
      setBusy(false);
    }
  };
  const bulkText = bulk?.kind === "disable"
    ? { title: t("fixAdmin.ops.qb.disableConfirmTitle"), confirm: t("fixAdmin.ops.qb.disableConfirm"), body: t("fixAdmin.ops.qb.disableConfirmBody"), reasonLabel: t("fixAdmin.ops.qb.disableReason"), required: true }
    : bulk?.kind === "restore"
      ? { title: t("fixAdmin.ops.qb.restoreSelected"), confirm: t("fixAdmin.qd.restore"), body: undefined, reasonLabel: t("fixAdmin.ops.qb.retireReason"), required: false }
      : {
        title: t("fixAdmin.ops.qb.retireConfirmTitle"), confirm: t("fixAdmin.ops.qb.retireConfirm"), reasonLabel: t("fixAdmin.ops.qb.retireReason"), required: false,
        body: bulk?.ids.length === 1
          ? fmt(t("fixAdmin.ops.qb.retireConfirmSingle"), { key: questions.find((question) => question.questionId === bulk.ids[0])?.stableKey ?? bulk.ids[0] })
          : t("fixAdmin.ops.qb.retireConfirmBody"),
      };
  const reasonMissing = Boolean(bulkText.required) && reason.trim().length < MIN_DISABLE_REASON;
  const iconButton = "inline-flex size-9 items-center justify-center rounded-full border bg-white disabled:cursor-not-allowed disabled:opacity-35";
  return <div className="space-y-6">
    <AdminPageHeader
      title={t("admin.questionBank.title")}
      description={t("admin.questionBank.subtitle")}
      breadcrumbs={[{ label: "Quản trị", href: `${basePath}/dashboard` }, { label: t("admin.sidebar.questionBank") }]}
      statusBadge={<AdminStatusBadge status={state === "error" ? "error" : "info"} label={pending ? t("admin.common.loading") : admin ? t("admin.common.readOnly") : t("fixAdmin.ops.common.fromCore")} />}
      primaryAction={<div className="flex flex-wrap gap-2">
        <Link href={`${basePath}/question-quality`} className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#14244B] hover:bg-[#F8FAFC]"><ChartColumn className="size-3.5" aria-hidden="true" />{t("adminOps.quality.title")}</Link>
        <Link href={`${basePath}/question-bank/insights`} className="inline-flex items-center gap-1.5 rounded-full border border-[#F3DFB0] bg-[#FFFBF2] px-3.5 py-2 text-xs font-semibold text-[#8A5A00] hover:bg-[#FFF6E0]"><Sparkles className="size-3.5" aria-hidden="true" />{t("bankAi.title")}</Link>
        {abilities.import && <Link href={`${basePath}/question-bank/import`} className="rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#14244B] hover:bg-[#F8FAFC]">{t("fixAdmin.ops.qb.import")}</Link>}
        {abilities.add && <Link href={`${basePath}/question-bank/new`} className="rounded-full bg-[#204195] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#183275]">{t("fixAdmin.ops.qb.add")}</Link>}
      </div>}
    />
    {admin && <p role="note" className="rounded-2xl border border-[#DCE4F3] bg-[#F8FAFC] px-4 py-3 text-xs text-[#33446B]">{t("fixAdmin.ops.qb.readOnlyNotice")}</p>}
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <AdminMetricCard title={t("fixAdmin.ops.qb.stat.total")} value={total} subtitle={t("fixAdmin.ops.qb.stat.totalSub")} icon={FileQuestion} isPending={pending} pendingText={t("admin.common.loading")} />
      <AdminMetricCard title={t("adminRoles.stat.waiting")} value={work ? waiting : null} subtitle={t("adminRoles.stat.waitingSub")} icon={Inbox} isPending={!work} pendingText={t("admin.common.loading")} />
      <AdminMetricCard title={t("adminRoles.stat.ai")} value={work ? work.generatedInReview : null} subtitle={t("adminRoles.stat.aiSub")} icon={Sparkles} isPending={!work} pendingText={t("admin.common.loading")} />
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("adminRoles.work.label")}>
      {views.map((item) => <button key={item.key} type="button" aria-pressed={view === item.key} onClick={() => { setView(item.key); setPage(1); }} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold ${view === item.key ? "bg-[#204195] text-white" : "border border-[#DCE4F3] bg-white text-[#607096] hover:text-[#204195]"}`}>
        {item.label}
        {item.count !== undefined && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${view === item.key ? "bg-white/20" : "bg-[#EEF2FD] text-[#204195]"}`}>{item.count}</span>}
      </button>)}
    </div>
    <div className="space-y-3 rounded-3xl border border-[#DCE4F3] bg-white p-4 shadow-xs sm:p-5">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="admin-qb-search" className="sr-only">{t("fixAdmin.ops.qb.searchLabel")}</label>
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#607096]" aria-hidden="true" />
          <input id="admin-qb-search" value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} className="w-full rounded-full border border-[#DCE4F3] bg-[#F8FAFC] py-2 pl-9 pr-4 text-xs text-[#14244B] focus:border-[#204195] focus:bg-white focus:outline-none" placeholder={t("fixAdmin.ops.qb.searchPlaceholder")} />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2">
          {canExport && <button type="button" onClick={exportSelected} disabled={selectedIds.size === 0 || pending} className="inline-flex items-center gap-2 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#204195] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-45"><Download className="size-4" aria-hidden="true" />{fmt(t("fixAdmin.ops.qb.exportSelected"), { n: selectedIds.size })}</button>}
          {expert && view === "retired" && <button type="button" onClick={() => openBulk("restore")} disabled={selectedIds.size === 0 || pending || busy} title={t("fixAdmin.ops.qb.restoreSelected")} aria-label={t("fixAdmin.ops.qb.restoreSelected")} className={`${iconButton} border-[#DCE4F3] text-[#204195] hover:bg-[#EEF2FD]`}><RotateCcw className="size-4" aria-hidden="true" /></button>}
          {expert && view !== "retired" && <button type="button" onClick={() => openBulk("retire")} disabled={selectedIds.size === 0 || pending || busy} title={t("fixAdmin.ops.qb.retireSelected")} aria-label={t("fixAdmin.ops.qb.retireSelected")} className={`${iconButton} border-[#E7C9CC] text-[#A16A72] hover:bg-rose-50 hover:text-[#8F4F58]`}><Trash2 className="size-4" aria-hidden="true" /></button>}
          {admin && view !== "retired" && <button type="button" onClick={() => openBulk("disable")} disabled={selectedIds.size === 0 || pending || busy} title={t("fixAdmin.ops.qb.disableSelected")} aria-label={t("fixAdmin.ops.qb.disableSelected")} className={`${iconButton} border-[#E7C9CC] text-[#A16A72] hover:bg-rose-50 hover:text-[#8F4F58]`}><ShieldAlert className="size-4" aria-hidden="true" /></button>}
        </div>
      </div>
      <div className="grid min-w-0 gap-2 md:grid-cols-3" role="group" aria-label={t("fixAdmin.ops.qb.filters")}>
        <label className="sr-only" htmlFor="admin-qb-competency-filter">{t("fixAdmin.ops.qb.competencyFilter")}</label>
        <select id="admin-qb-competency-filter" value={competencyFilter} onChange={(event) => { setCompetencyFilter(event.target.value); setPage(1); }} className="w-full min-w-0 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs text-[#33446B] focus:border-[#204195] focus:outline-none">
          <option value="all">{t("admin.common.all")} · {t("fixAdmin.ops.qb.competencyFilter")}</option>
          {competencies.map((concept) => <option key={concept.concept_id} value={concept.concept_id}>{concept.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="admin-qb-difficulty-filter">{t("fixAdmin.ops.qb.difficultyFilter")}</label>
        <select id="admin-qb-difficulty-filter" value={difficultyFilter} onChange={(event) => { setDifficultyFilter(event.target.value); setPage(1); }} className="w-full min-w-0 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs text-[#33446B] focus:border-[#204195] focus:outline-none">
          <option value="all">{t("admin.common.all")} · {t("fixAdmin.ops.qb.difficultyFilter")}</option>
          {DIFFICULTY_BANDS.map((value) => <option key={value} value={value}>{label("difficulty", value)}</option>)}
        </select>
        <label className="sr-only" htmlFor="admin-qb-type-filter">{t("fixAdmin.ops.qb.typeFilter")}</label>
        <select id="admin-qb-type-filter" value={typeFilter} onChange={(event) => { setTypeFilter(event.target.value); setPage(1); }} className="w-full min-w-0 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs text-[#33446B] focus:border-[#204195] focus:outline-none">
          <option value="all">{t("admin.common.all")} · {t("fixAdmin.ops.qb.typeFilter")}</option>
          {QUESTION_TYPES.map((value) => <option key={value} value={value}>{label("type", value)}</option>)}
        </select>
      </div>
    </div>
    {actionMessage && <p role="status" className="rounded-xl border border-[#DCE4F3] bg-white px-4 py-3 text-sm text-[#33446B]">{actionMessage}</p>}
    <div className="overflow-hidden rounded-3xl border border-[#DCE4F3] bg-white shadow-xs">
      <div className="overflow-x-auto"><table className="w-full min-w-[940px] table-fixed text-left text-xs"><thead><tr className="border-b border-[#EAEFF8] bg-[#F8FAFC] text-[11px] font-bold uppercase text-[#607096]">
        {canExport && <th className="w-12 px-3 py-4 text-center"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleQuestions} disabled={visibleIds.length === 0} aria-label={t("fixAdmin.ops.qb.selectPage")} className="size-4 rounded border-[#CBD5E1] accent-[#9FB2D4]" /></th>}
        <th className={`${th} w-[35%]`}>{t("fixAdmin.ops.qb.table.question")}</th>
        <th className={`${th} w-[18%]`}>{t("fixAdmin.ops.qb.table.competency")}</th>
        <th className={`${th} w-[10%] whitespace-nowrap text-center`}>{t("fixAdmin.ops.qb.table.difficulty")}</th>
        <th className={`${th} w-[12%] text-center`}>{t("fixAdmin.ops.qb.table.type")}</th>
        <th className={`${th} w-[10%] whitespace-nowrap text-center`}>{t("fixAdmin.ops.qb.table.duration")}</th>
        <th className={`${th} w-[15%] whitespace-nowrap text-right`}>{t("fixAdmin.ops.qb.table.status")}</th>
      </tr></thead><tbody className="divide-y divide-[#EAEFF8]">
        {pending ? <tr><td colSpan={columnCount} className="p-8 text-center text-[#607096]">{t("fixAdmin.ops.qb.loading")}</td></tr>
          : state === "forbidden" ? <tr><td colSpan={columnCount} className="p-8 text-center text-[#C43B3B]">{t("fixAdmin.ops.qb.forbidden")}</td></tr>
          : state === "error" ? <tr><td colSpan={columnCount} className="p-8"><AdminEmptyState variant="error" title={t("fixAdmin.ops.qb.errorTitle")} description={t("fixAdmin.ops.qb.errorDesc")} onRetry={() => setReloadToken((n) => n + 1)} /></td></tr>
          : questions.length === 0 ? <tr><td colSpan={columnCount} className="p-8"><AdminEmptyState title={t("fixAdmin.ops.qb.emptyTitle")} description={t("fixAdmin.ops.qb.emptyDesc")} /></td></tr>
          : questions.map((question) => <tr key={question.questionId} className="hover:bg-[#F8FAFC]">
            {canExport && <td className="px-3 py-4 text-center align-top"><input type="checkbox" checked={selectedIds.has(question.questionId)} onChange={() => toggleQuestion(question.questionId)} aria-label={fmt(t("fixAdmin.ops.qb.selectQuestion"), { key: question.stableKey })} className="size-4 rounded border-[#CBD5E1] accent-[#9FB2D4]" /></td>}
            <td className="px-4 py-4 align-top"><div className="min-w-0 space-y-1">
              <Link href={`${basePath}/question-bank/${question.questionId}`} title={question.stableKey} className="block font-bold text-[#14244B] [overflow-wrap:anywhere] hover:underline">{question.stableKey}</Link>
              <span className="flex flex-wrap gap-1.5">
                <span className="inline-flex rounded-md bg-[#EEF2FD] px-1.5 py-0.5 text-[11px] font-semibold text-[#204195]" title={`${t("fixAdmin.ops.qb.versionPrefix")} ${question.currentVersion.version}`}>v{question.currentVersion.version}</span>
                {question.currentVersion.generated && <span className="inline-flex rounded-md bg-[#FFF6E0] px-1.5 py-0.5 text-[11px] font-semibold text-[#8A5A00]">{t("adminRoles.aiBadge")}</span>}
                {question.currentVersion.provenance && !question.currentVersion.generated && <span className="inline-flex rounded-md bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#33446B]">{label("provenance", question.currentVersion.provenance)}</span>}
                {view === "initial" && Boolean(question.askedCount) && <span className="inline-flex rounded-md bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] font-semibold text-[#33446B] tabular-nums">{fmt(t("adminRoles.askedCount"), { n: question.askedCount ?? 0 })}</span>}
              </span>
              <p className="line-clamp-2 break-words text-[#607096]" title={question.currentVersion.canonicalText}>{question.currentVersion.localizedText || question.currentVersion.canonicalText}</p>
            </div></td>
            <td className="px-4 py-4 align-top text-[#14244B] [overflow-wrap:anywhere]" title={question.taxonomy.primaryCompetency?.conceptId}>{question.taxonomy.primaryCompetency?.label || question.taxonomy.primaryCompetency?.conceptId || "—"}</td>
            <td className="whitespace-nowrap px-4 py-4 text-center align-top text-[#14244B]">{label("difficulty", question.currentVersion.difficultyBand)}</td>
            <td className="px-4 py-4 text-center align-top text-[#14244B]">{label("type", question.currentVersion.questionType)}</td>
            <td className="whitespace-nowrap px-4 py-4 text-center align-top text-[#14244B] tabular-nums">{question.currentVersion.softAnswerSeconds} giây</td>
            <td className="px-4 py-4 text-right align-top"><AdminStatusBadge status={question.retiredAt ? "archived" : badge(question).tone} label={question.retiredAt ? t("adminRoles.work.retired") : badge(question).label} className="whitespace-nowrap" /></td>
          </tr>)}
      </tbody></table></div>
      {state === "ready" && total !== null && total > PAGE_SIZE && (
        <div className="border-t border-[#EAEFF8] bg-[#F8FAFC] px-6 py-3">
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
        </div>
      )}
    </div>
    <ConfirmDialog
      open={bulk !== null}
      title={bulkText.title}
      body={<div className="space-y-3">
        {bulkText.body && <p>{bulkText.body}</p>}
        <label className="block text-xs font-semibold text-[#14244B]">{bulkText.reasonLabel}
          <textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={500} className="mt-1 w-full rounded-xl border border-[#DCE4F3] p-2 text-sm text-[#14244B]" />
        </label>
      </div>}
      confirmLabel={busy ? t("admin.common.loading") : bulkText.confirm}
      cancelLabel={t("admin.common.cancel")}
      tone={bulk?.kind === "restore" ? "default" : "danger"}
      busy={busy || reasonMissing}
      onConfirm={() => void runBulk()}
      onCancel={() => setBulk(null)}
    />
  </div>;
}
