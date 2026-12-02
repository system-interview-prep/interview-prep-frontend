"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Server, Activity, MessageSquare, Users, ArrowUpRight, RefreshCw, Cpu, HeartPulse, FileCheck2, CalendarDays, BriefcaseBusiness, Headset, AlertTriangle, AlertOctagon, CheckCircle2, CircleHelp } from "lucide-react";
import { adminApi, AdminOverviewData } from "@/lib/apiClient";
import { jobProfileApi } from "../services/jobProfile.service";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { useAdminAlerts } from "@features/admin/pipeline/hooks/useAdminAlerts";
import AdminPageHeader from "./primitives/AdminPageHeader";
import AdminMetricCard from "./primitives/AdminMetricCard";
import { type AdminStatusType } from "./primitives/AdminStatusBadge";
import InterviewTrends from "./InterviewTrends";
import { adminOpsService, type HealthStatus, type SystemHealth } from "@features/admin/services/adminOps.service";
import { alertKey, alertText, clock } from "@features/admin/pipeline/utils/pipelineFormat";

const HEALTH_PILL: Record<HealthStatus, AdminStatusType> = { ok: "healthy", warn: "warning", down: "error", off: "unavailable" };

const DOT: Partial<Record<AdminStatusType, string>> = {
  healthy: "bg-emerald-500",
  warning: "bg-amber-500",
  error: "bg-red-500",
  unavailable: "bg-zinc-400",
};

type RangePreset = "today" | "7d" | "30d" | "90d" | "custom";
const localDateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const isDateKey = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && localDateKey(new Date(`${value}T12:00:00`)) === value;
const dateOffset = (date: Date, days: number) => {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  next.setDate(next.getDate() + days);
  return localDateKey(next);
};
const dateTimeBound = (date: string, end = false) => `${end ? dateOffset(new Date(`${date}T12:00:00`), 1) : date}T00:00:00+07:00`;
function periodDelta(current: number | null | undefined, previous: number | undefined) {
  if (current == null || previous == null || previous === 0) return undefined;
  const change = ((current - previous) / previous) * 100;
  return { value: `${Math.abs(change).toFixed(0)}%`, isPositive: change >= 0 };
}

/** Compact service state: a pill with a colored dot; the AI pill opens the AI page. */
function ServicePill({
  icon: Icon,
  title,
  status,
  statusLabel,
  href,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  status: AdminStatusType;
  statusLabel: string;
  href?: string;
}) {
  const body = (
    <>
      <Icon className="size-3.5 shrink-0 text-[#204195]" />
      <span className="font-semibold text-[#14244B]">{title}</span>
      <span className="text-[#C2CBDD]" aria-hidden="true">·</span>
      <span className={`size-1.5 shrink-0 rounded-full ${DOT[status] ?? "bg-slate-400"}`} aria-hidden="true" />
      <span className="text-[#475569]">{statusLabel}</span>
      {href ? <ArrowUpRight className="size-3 shrink-0 text-[#607096]" aria-hidden="true" /> : null}
    </>
  );
  const cls = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DCE4F3] bg-white px-3 py-1.5 text-xs shadow-2xs";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-[#204195]/50`}>
      {body}
    </Link>
  ) : (
    <span className={cls}>{body}</span>
  );
}

/**
 * The single place for platform-wide numbers: service status, interview
 * activity, monthly trend and mode breakdown (formerly the "Phân tích" page),
 * and content counts. Detail lives on the dedicated pages.
 */
export default function AdminOverviewDashboard() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { errorCount, warningCount, visible: visibleAlerts, isLoaded: alertsLoaded } = useAdminAlerts();
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [overviewData, setOverviewData] = useState<AdminOverviewData | null>(null);
  const [jobProfileCount, setJobProfileCount] = useState<number | null>(null);
  const [jobProfiles, setJobProfiles] = useState<Array<{ id: string; title: string }>>([]);
  const [range, setRange] = useState<RangePreset>("7d");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [interviewMode, setInterviewMode] = useState("");
  const [jobProfileId, setJobProfileId] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [backendStatus, setBackendStatus] = useState<"healthy" | "unavailable" | "unknown">("unknown");
  const [infra, setInfra] = useState<SystemHealth | null>(null);

  useEffect(() => {
    const today = localDateKey(new Date());
    const requestedEnd = searchParams.get("end_date");
    const initialEnd = isDateKey(requestedEnd) ? requestedEnd : today;
    const requestedStart = searchParams.get("start_date");
    const initialStart = isDateKey(requestedStart) ? requestedStart : dateOffset(new Date(`${initialEnd}T12:00:00`), -6);
    setStartDate(initialStart);
    setEndDate(initialEnd);
    const requestedMode = searchParams.get("interview_mode");
    setInterviewMode(requestedMode && ["chat", "voice", "video"].includes(requestedMode) ? requestedMode : "");
    setJobProfileId(searchParams.get("job_profile_id") ?? "");
    setRange(searchParams.has("start_date") || searchParams.has("end_date") ? "custom" : "7d");
  // Read URL filters once on mount; subsequent filter changes are written by updateFilters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    void adminOpsService.systemHealth().then((health) => alive && setInfra(health)).catch(() => alive && setInfra(null));
    void jobProfileApi.list({ limit: 100 }).then((response) => {
      if (!alive) return;
      setJobProfileCount(response.data.total ?? response.data.items?.length ?? 0);
      setJobProfiles((response.data.items ?? []).map((item) => ({ id: item.id, title: item.title })));
    }).catch(() => alive && setJobProfileCount(null));
    return () => { alive = false; };
  }, [refreshKey]);

  useEffect(() => {
    if (!startDate || !endDate) return;
    const controller = new AbortController();
    setLoading(true);
    setOverviewData(null);
    setBackendStatus("unknown");
    void adminApi.getOverview({
      start_date: dateTimeBound(startDate),
      end_date: dateTimeBound(endDate, true),
      interview_mode: interviewMode ? interviewMode as "chat" | "voice" | "video" : undefined,
      job_profile_id: jobProfileId || undefined,
      signal: controller.signal,
    }).then((response) => {
      if (controller.signal.aborted) return;
      if (response.data?.success && response.data.overview) {
        setOverviewData(response.data.overview);
        setBackendStatus("healthy");
        setUpdatedAt(new Date());
      } else setBackendStatus("unavailable");
    }).catch(() => {
      if (!controller.signal.aborted) setBackendStatus("unavailable");
    }).finally(() => {
      if (!controller.signal.aborted) {
        setLoading(false);
        setIsRefreshing(false);
      }
    });
    return () => controller.abort();
  }, [startDate, endDate, interviewMode, jobProfileId, refreshKey]);

  const updateFilters = useCallback((next: { start: string; end: string; preset?: RangePreset; mode?: string; job?: string }) => {
    setStartDate(next.start);
    setEndDate(next.end);
    setRange(next.preset ?? (next.start !== startDate || next.end !== endDate ? "custom" : range));
    if (next.mode !== undefined) setInterviewMode(next.mode);
    if (next.job !== undefined) setJobProfileId(next.job);
    const params = new URLSearchParams(searchParams.toString());
    params.set("start_date", next.start);
    params.set("end_date", next.end);
    const mode = next.mode ?? interviewMode;
    const job = next.job ?? jobProfileId;
    if (mode) params.set("interview_mode", mode); else params.delete("interview_mode");
    if (job) params.set("job_profile_id", job); else params.delete("job_profile_id");
    router.replace(`${window.location.pathname}?${params.toString()}`, { scroll: false });
  }, [interviewMode, jobProfileId, range, router, searchParams, startDate, endDate]);

  const chooseRange = (preset: Exclude<RangePreset, "custom">) => {
    const today = localDateKey(new Date());
    const days = preset === "today" ? 0 : preset === "7d" ? 6 : preset === "30d" ? 29 : 89;
    updateFilters({ start: dateOffset(new Date(`${today}T12:00:00`), -days), end: today, preset });
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshKey((key) => key + 1);
  };

  const healthy = backendStatus === "healthy";
  const aiStatus: AdminStatusType = !alertsLoaded ? "unknown" : errorCount ? "error" : warningCount ? "warning" : "healthy";
  const aiLabel = !alertsLoaded
    ? t("admin.common.loading")
    : errorCount
    ? fmt(t("overview2.ai.errors"), { n: errorCount })
    : warningCount
      ? fmt(t("overview2.ai.warnings"), { n: warningCount })
      : t("overview2.ai.ok");
  const pending = loading;
  const selectedRangeLabel = useMemo(() => `${startDate} — ${endDate}`, [startDate, endDate]);
  const drilldownParams = useMemo(() => {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", dateTimeBound(startDate));
    if (endDate) params.set("end_date", dateTimeBound(endDate, true));
    if (jobProfileId) params.set("job_profile_id", jobProfileId);
    if (interviewMode) params.set("mode", interviewMode);
    return params.toString();
  }, [startDate, endDate, jobProfileId, interviewMode]);

  return (
    <div className="min-w-0 space-y-6">
      <AdminPageHeader
        title={t("fixAdmin.overview.title")}
        description={t("overview2.subtitle")}
        breadcrumbs={[{ label: t("fixAdmin.detail.breadcrumbAdmin"), href: "/admin/dashboard" }, { label: t("admin.sidebar.group.overview") }]}
        primaryAction={
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-2 rounded-full border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#14244B] shadow-2xs transition-all hover:bg-[#F8FAFC] disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin motion-reduce:animate-none" : ""}`} />
            <span>{t("admin.dashboard.refresh")}</span>
          </button>
        }
      />

      <section aria-label={t("dashboard.filters.title")} className="rounded-2xl border border-[#DCE4F3] bg-white p-3 shadow-2xs sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl bg-[#F5F7FB] p-1">
            {(["today", "7d", "30d", "90d"] as const).map((preset) => (
              <button key={preset} type="button" onClick={() => chooseRange(preset)} aria-pressed={range === preset}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${range === preset ? "bg-[#2563EB] text-white shadow-sm" : "text-[#475569] hover:bg-white"}`}>
                {t(`dashboard.range.${preset}`)}
              </button>
            ))}
            <button type="button" onClick={() => setRange("custom")} aria-pressed={range === "custom"}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${range === "custom" ? "bg-[#2563EB] text-white shadow-sm" : "text-[#475569] hover:bg-white"}`}>
              {t("dashboard.range.custom")}
            </button>
          </div>
          {range === "custom" && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="dashboard-start-date">{t("dashboard.filters.from")}</label>
              <input id="dashboard-start-date" type="date" value={startDate} max={endDate} onChange={(event) => updateFilters({ start: event.target.value, end: endDate })}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs text-[#14244B] focus:border-[#2563EB] focus:outline-none" />
              <span className="text-xs text-[#94A3B8]">—</span>
              <label className="sr-only" htmlFor="dashboard-end-date">{t("dashboard.filters.to")}</label>
              <input id="dashboard-end-date" type="date" value={endDate} min={startDate} max={localDateKey(new Date())} onChange={(event) => updateFilters({ start: startDate, end: event.target.value })}
                className="h-9 rounded-lg border border-[#E2E8F0] px-2 text-xs text-[#14244B] focus:border-[#2563EB] focus:outline-none" />
            </div>
          )}
          <div className="mx-1 hidden h-8 w-px bg-[#E2E8F0] md:block" />
          <label className="flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#475569]">
            <BriefcaseBusiness className="size-3.5 text-[#64748B]" />
            <span className="sr-only">{t("dashboard.filters.position")}</span>
            <select value={jobProfileId} onChange={(event) => updateFilters({ start: startDate, end: endDate, job: event.target.value })}
              className="max-w-40 bg-transparent outline-none">
              <option value="">{t("dashboard.filters.allPositions")}</option>
              {jobProfiles.map((profile) => <option key={profile.id} value={profile.id}>{profile.title}</option>)}
            </select>
          </label>
          {(interviewMode || jobProfileId || range !== "7d") && <button type="button" onClick={() => {
            const today = localDateKey(new Date());
            updateFilters({ start: dateOffset(new Date(`${today}T12:00:00`), -6), end: today, preset: "7d", mode: "", job: "" });
          }} className="h-9 rounded-lg px-2.5 text-xs font-semibold text-[#2563EB] hover:bg-[#EFF6FF]">{t("dashboard.filters.reset")}</button>}
          <label className="flex h-9 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#475569]">
            <Headset className="size-3.5 text-[#64748B]" />
            <span className="sr-only">{t("dashboard.filters.mode")}</span>
            <select value={interviewMode} onChange={(event) => updateFilters({ start: startDate, end: endDate, mode: event.target.value })}
              className="max-w-36 bg-transparent outline-none">
              <option value="">{t("dashboard.filters.allModes")}</option>
              <option value="chat">Chat</option><option value="voice">Voice</option><option value="video">Video</option>
            </select>
          </label>
          <span className="ml-auto flex items-center gap-1.5 text-[11px] text-[#64748B]" aria-live="polite">
            <CalendarDays className="size-3.5" />
            {updatedAt ? `${t("dashboard.filters.updated")} ${updatedAt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : selectedRangeLabel}
          </span>
        </div>
        {loading && <div className="mt-3 h-0.5 overflow-hidden rounded-full bg-[#EFF4FC]"><div className="h-full w-1/3 animate-pulse rounded-full bg-[#2563EB]" /></div>}
      </section>
      {backendStatus === "unavailable" && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">{t("dashboard.loadError")}</div>}

      {/* Service state as one compact row; only services with a real check are shown. */}
      <div className="-mt-2 flex flex-wrap items-center gap-2" aria-label={t("overview2.services.title")}>
        <ServicePill
          icon={Server}
          title={t("overview2.services.backend")}
          status={healthy ? "healthy" : backendStatus === "unknown" ? "unknown" : "unavailable"}
          statusLabel={healthy ? t("fixAdmin.status.healthy") : backendStatus === "unknown" ? t("admin.common.loading") : t("fixAdmin.status.offline")}
        />
        <ServicePill icon={Cpu} title={t("overview2.services.ai")} status={aiStatus} statusLabel={aiLabel} href="/admin/ai" />
        <ServicePill
          icon={HeartPulse}
          title={t("adminOps.health.pill")}
          status={infra ? HEALTH_PILL[infra.overall] : "unknown"}
          statusLabel={infra ? t(`adminOps.health.overall.${infra.overall}`) : loading ? t("admin.common.loading") : t("adminOps.health.unknown")}
          href="/admin/system"
        />
      </div>


      <section aria-label={t("overview2.activity.title")} className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#14244B]">{t("overview2.activity.title")}</h2>
            <p className="mt-0.5 text-xs text-[#607096]">{t("overview2.activity.desc")}</p>
          </div>
          <Link href="/admin/interviews" className="inline-flex items-center gap-1 text-xs font-semibold text-[#204195] hover:underline">
            {t("overview2.activity.open")}
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <AdminMetricCard
            title={t("dashboard.metric.candidates")}
            value={overviewData?.totalCandidates}
            unit={t("dashboard.metric.people")}
            subtitle={t("dashboard.metric.candidatesSub")}
            icon={Users}
            delta={periodDelta(overviewData?.totalCandidates, overviewData?.previousPeriod?.totalCandidates)}
            footerAction={<Link href={`/admin/interviews?${drilldownParams}`} className="shrink-0 font-semibold text-[#2563EB] hover:underline">{t("dashboard.metric.openSessions")}</Link>}
            isPending={pending}
            pendingText={backendStatus === "unavailable" ? t("admin.common.noData") : t("admin.common.loading")}
          />
          <AdminMetricCard
            title={t("admin.dashboard.totalSessions")}
            value={overviewData?.totalSessions}
            unit={t("admin.interviews.sessionUnit")}
            subtitle={t("dashboard.metric.sessionsSub")}
            icon={MessageSquare}
            delta={periodDelta(overviewData?.totalSessions, overviewData?.previousPeriod?.totalSessions)}
            footerAction={<Link href={`/admin/interviews?${drilldownParams}`} className="shrink-0 font-semibold text-[#2563EB] hover:underline">{t("dashboard.metric.openSessions")}</Link>}
            isPending={pending}
            pendingText={backendStatus === "unavailable" ? t("admin.common.noData") : t("admin.common.loading")}
          />
          <AdminMetricCard
            title={t("dashboard.metric.reports")}
            value={overviewData?.gradedSessions}
            unit={t("admin.interviews.sessionUnit")}
            subtitle={`${overviewData?.averageScore != null ? `${t("dashboard.metric.averageScore")}: ${overviewData.averageScore.toFixed(1)}/100` : t("dashboard.metric.noScores")} · ${t("dashboard.metric.compared")}`}
            icon={FileCheck2}
            delta={periodDelta(overviewData?.gradedSessions, overviewData?.previousPeriod?.gradedSessions)}
            footerAction={<Link href={`/admin/interviews?${drilldownParams}&report=graded`} className="shrink-0 font-semibold text-[#2563EB] hover:underline">{t("dashboard.metric.openSessions")}</Link>}
            isPending={pending}
            pendingText={backendStatus === "unavailable" ? t("admin.common.noData") : t("admin.common.loading")}
          />
          <AdminMetricCard
            title={t("admin.dashboard.activeSessions")}
            value={overviewData?.activeSessions}
            unit={t("admin.interviews.sessionUnit")}
            subtitle={t("overview2.activity.activeSub")}
            icon={Activity}
            footerAction={<Link href={`/admin/interviews?${drilldownParams}&report=open`} className="shrink-0 font-semibold text-[#2563EB] hover:underline">{t("dashboard.metric.openSessions")}</Link>}
            isPending={pending}
            pendingText={backendStatus === "unavailable" ? t("admin.common.noData") : t("admin.common.loading")}
          />
        </div>
      </section>

      <section id="trends" aria-label={t("overview2.trends.title")} className="scroll-mt-6 space-y-3">
        <div>
          <h2 className="text-base font-bold text-[#14244B]">{t("overview2.trends.title")}</h2>
          <p className="mt-0.5 text-xs text-[#607096]">{t("overview2.trends.desc")}</p>
        </div>
        <InterviewTrends data={overviewData} drilldownParams={drilldownParams} isLoading={loading} />
      </section>

      <section className="grid grid-cols-1 gap-4 xl:grid-cols-12" aria-label={t("dashboard.operations.title")}>
        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5 xl:col-span-4">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><h2 className="text-sm font-bold text-[#0F172A]">{t("dashboard.operations.ai")}</h2><p className="mt-1 text-xs text-[#64748B]">{t("dashboard.operations.aiSub")}</p></div>
            <Link href="/admin/ai" className="text-xs font-semibold text-[#2563EB] hover:underline">{t("dashboard.operations.open")}</Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#FEF2F2] p-3"><p className="text-[11px] font-medium text-[#991B1B]">{t("dashboard.operations.errors")}</p><p className="mt-1 text-2xl font-bold tabular-nums text-[#B91C1C]">{alertsLoaded ? errorCount : "—"}</p></div>
            <div className="rounded-xl bg-[#FFFBEB] p-3"><p className="text-[11px] font-medium text-[#92400E]">{t("dashboard.operations.warnings")}</p><p className="mt-1 text-2xl font-bold tabular-nums text-[#B45309]">{alertsLoaded ? warningCount : "—"}</p></div>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-[#64748B]">{t("dashboard.operations.aiLimit")}</p>
        </article>

        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h2 className="text-sm font-bold text-[#0F172A]">{t("dashboard.operations.health")}</h2><p className="mt-1 text-xs text-[#64748B]">{t("dashboard.operations.healthSub")}</p></div>
            <Link href="/admin/system" className="text-xs font-semibold text-[#2563EB] hover:underline">{t("dashboard.operations.open")}</Link>
          </div>
          <ul className="space-y-2">
            {infra?.checks.map((check) => {
              const Icon = check.status === "ok" ? CheckCircle2 : check.status === "warn" ? AlertTriangle : check.status === "down" ? AlertOctagon : CircleHelp;
              const tone = check.status === "ok" ? "text-emerald-600" : check.status === "warn" ? "text-amber-600" : check.status === "down" ? "text-red-600" : "text-slate-400";
              return <li key={check.key} className="flex items-center gap-2 text-xs">
                <Icon className={`size-4 shrink-0 ${tone}`} />
                <span className="min-w-0 flex-1 truncate font-medium text-[#334155]">{t(`adminOps.health.check.${check.key}`)}</span>
                <span className={`shrink-0 font-semibold ${tone}`}>{t(`adminOps.health.status.${check.status}`)}</span>
              </li>;
            }) ?? <li className="py-4 text-center text-xs text-[#64748B]">{t("adminOps.health.unknown")}</li>}
          </ul>
          {infra?.checkedAt && <p className="mt-3 border-t border-[#F1F5F9] pt-2 text-[10px] text-[#94A3B8]">{t("adminOps.health.checkedAt").replace("{time}", new Date(infra.checkedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }))}</p>}
        </article>

        <article className="rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5 xl:col-span-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div><h2 className="text-sm font-bold text-[#0F172A]">{t("dashboard.operations.actions")}</h2><p className="mt-1 text-xs text-[#64748B]">{t("dashboard.operations.actionsSub")}</p></div>
            <Link href="/admin/ai" className="inline-flex items-center gap-1 text-xs font-semibold text-[#2563EB] hover:underline">{t("dashboard.operations.open")} <ArrowUpRight className="size-3" /></Link>
          </div>
          {!alertsLoaded ? <div className="rounded-xl bg-[#F8FAFC] px-3 py-5 text-center text-xs text-[#64748B]">{t("admin.common.loading")}</div> : visibleAlerts.length ? <ul className="space-y-1.5">
            {visibleAlerts.slice(0, 4).map((alert) => {
              const copy = alertText(alert, t);
              return <li key={alertKey(alert)} className="flex items-start gap-2 rounded-lg bg-[#F8FAFC] px-2.5 py-2">
                <Link href={alert.sessions[0] ? `/admin/interviews/${encodeURIComponent(alert.sessions[0].id)}` : "/admin/ai"} className="flex min-w-0 flex-1 items-start gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]">
                  {alert.severity === "error" ? <AlertOctagon className="mt-0.5 size-3.5 shrink-0 text-red-600" /> : <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />}
                  <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-[#334155]">{copy.title}</p><p className="mt-0.5 line-clamp-2 text-[10px] leading-4 text-[#64748B]">{copy.detail}</p></div>
                </Link>
                {alert.lastAt && <span className="shrink-0 text-[10px] text-[#94A3B8]">{clock(alert.lastAt)}</span>}
              </li>;
            })}
          </ul> : <div className="rounded-xl bg-emerald-50 px-3 py-5 text-center text-xs font-medium text-emerald-700">{t("dashboard.operations.noActions")}</div>}
        </article>
      </section>

      <section aria-label={t("overview2.content.title")} className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-[#14244B]">{t("overview2.content.title")}</h2>
          <p className="mt-0.5 text-xs text-[#607096]">{t("overview2.content.desc")}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link
            href="/admin/job-descriptions"
            className="group flex items-center justify-between gap-3 rounded-xl border border-[#DCE4F3] bg-white px-4 py-3 shadow-2xs transition-colors hover:border-[#204195]/50"
          >
            <span className="min-w-0">
              <span className="block truncate text-xs font-semibold text-[#607096]">{t("admin.sidebar.jobBoard")}</span>
              <span className="mt-0.5 flex items-baseline gap-1">
                <span className="text-xl font-bold tabular-nums text-[#14244B]">
                  {jobProfileCount !== null ? jobProfileCount : loading ? "…" : "—"}
                </span>
                <span className="text-xs text-[#607096]">{t("admin.jobProfile.unit")}</span>
              </span>
            </span>
            <ArrowUpRight className="size-4 shrink-0 text-[#607096] transition-colors group-hover:text-[#204195]" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
}
