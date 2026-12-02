"use client";

import Link from "next/link";
import { Activity, MessageSquare, Mic, Video } from "lucide-react";
import type { AdminOverviewData } from "@/lib/apiClient";
import { useLanguage } from "@/i18n/LanguageProvider";
import AdminEmptyState from "./primitives/AdminEmptyState";

type TrendPoint = { month: string; key?: string; count: number };

export function monthLabel(value: string, granularity: AdminOverviewData["granularity"] = "day") {
  const numeric = /^(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (numeric) return `Th${Number(numeric[1])}/${numeric[2].slice(2)}`;
  const englishMonth = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(value.trim().slice(0, 3).toLowerCase());
  if (englishMonth >= 0) return `Th${englishMonth + 1}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const options: Intl.DateTimeFormatOptions = granularity === "hour"
    ? { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }
    : granularity === "week"
      ? { day: "2-digit", month: "short", timeZone: "Asia/Ho_Chi_Minh" }
      : { day: "2-digit", month: "2-digit", timeZone: "Asia/Ho_Chi_Minh" };
  return new Intl.DateTimeFormat("vi-VN", options).format(date);
}

function TrendChart({ data, granularity }: { data: TrendPoint[]; granularity: AdminOverviewData["granularity"] }) {
  const width = 720;
  const height = 250;
  const pad = { top: 18, right: 14, bottom: 34, left: 36 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const max = Math.max(1, ...data.map((point) => point.count));
  const times = data.map((point) => Date.parse(point.month));
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const points = data.map((point, index) => ({
    ...point,
    x: pad.left + (data.length <= 1 ? plotWidth / 2 : Number.isFinite(times[index]) && maxTime > minTime
      ? ((times[index] - minTime) / (maxTime - minTime)) * plotWidth
      : index * plotWidth / (data.length - 1)),
    y: pad.top + plotHeight - (point.count / max) * plotHeight,
  }));
  const line = points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  const area = points.length ? `${line} L${points.at(-1)!.x},${pad.top + plotHeight} L${points[0].x},${pad.top + plotHeight} Z` : "";
  const labelStep = Math.max(1, Math.ceil(points.length / 7));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="h-56 w-full overflow-visible" role="img" aria-label="Xu hướng số phiên phỏng vấn theo thời gian">
      <defs>
        <linearGradient id="admin-trend-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.015" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((tick) => {
        const y = pad.top + plotHeight * tick / 4;
        const value = Math.round(max * (4 - tick) / 4);
        return <g key={tick}><line x1={pad.left} x2={width - pad.right} y1={y} y2={y} stroke="#E8EEF7" strokeDasharray="3 5" /><text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#94A3B8" fontSize="11">{value}</text></g>;
      })}
      {points.length > 1 && <path d={area} fill="url(#admin-trend-fill)" />}
      {points.length > 1 && <path d={line} fill="none" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
      {points.map((point, index) => <g key={point.key ?? point.month}>
        <circle cx={point.x} cy={point.y} r="10" fill="#2563EB" opacity="0" className="transition-opacity hover:opacity-10" />
        <circle cx={point.x} cy={point.y} r={index === points.length - 1 ? 4 : 3} fill="white" stroke="#2563EB" strokeWidth="2" vectorEffect="non-scaling-stroke"><title>{monthLabel(point.month, granularity)}: {point.count}</title></circle>
        {(index % labelStep === 0 || index === points.length - 1) && <text x={point.x} y={height - 8} textAnchor="middle" fill="#64748B" fontSize="11">{monthLabel(point.month, granularity)}</text>}
      </g>)}
    </svg>
  );
}

export default function InterviewTrends({ data, drilldownParams = "", isLoading = false }: { data: AdminOverviewData | null; drilldownParams?: string; isLoading?: boolean }) {
  const { t } = useLanguage();
  const trend = data?.monthlyTrend ?? [];
  const modes = [
    { key: "chat", label: "Chat", count: data?.modes.chat ?? 0, color: "#2563EB", Icon: MessageSquare },
    { key: "voice", label: "Voice", count: data?.modes.voice ?? 0, color: "#06B6D4", Icon: Mic },
    { key: "video", label: "Video", count: data?.modes.video ?? 0, color: "#8B5CF6", Icon: Video },
  ];
  const modeTotal = modes.reduce((sum, mode) => sum + mode.count, 0);
  const modeHref = (mode: string) => {
    const params = new URLSearchParams(drilldownParams);
    params.set("mode", mode);
    return `/admin/interviews?${params.toString()}`;
  };
  let cursor = 0;
  const donut = modes.map((mode) => {
    const start = cursor;
    cursor += modeTotal ? mode.count / modeTotal * 100 : 0;
    return `${mode.color} ${start}% ${cursor}%`;
  }).join(", ");

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5 lg:col-span-7" aria-labelledby="dashboard-trend-title">
        <div className="mb-2 flex items-start justify-between gap-4">
          <div><h3 id="dashboard-trend-title" className="text-sm font-bold text-[#0F172A]">{t("dashboard.chart.trend")}</h3><p className="mt-1 text-xs text-[#64748B]">{t("dashboard.chart.trendSub")}</p></div>
          <Activity className="size-4 shrink-0 text-[#2563EB]" />
        </div>
        {isLoading ? <div className="mt-4 h-56 animate-pulse rounded-xl bg-[#F1F5F9] motion-reduce:animate-none" aria-label={t("admin.common.loading")} /> : trend.length ? <TrendChart data={trend} granularity={data?.granularity} /> : <AdminEmptyState title={t("dashboard.chart.emptyTrend")} description={t("dashboard.chart.emptyTrendSub")} />}
      </section>

      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.03)] sm:p-5 lg:col-span-5" aria-labelledby="dashboard-mode-title">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div><h3 id="dashboard-mode-title" className="text-sm font-bold text-[#0F172A]">{t("dashboard.chart.modes")}</h3><p className="mt-1 text-xs text-[#64748B]">{t("dashboard.chart.modesSub")}</p></div>
          <Activity className="size-4 shrink-0 text-[#2563EB]" />
        </div>
        {isLoading ? <div className="flex h-48 animate-pulse items-center justify-center gap-6 motion-reduce:animate-none"><div className="size-36 rounded-full bg-[#F1F5F9]" /><div className="space-y-3"><div className="h-4 w-32 rounded bg-[#F1F5F9]" /><div className="h-4 w-32 rounded bg-[#F1F5F9]" /><div className="h-4 w-32 rounded bg-[#F1F5F9]" /></div></div> : modeTotal ? <div className="flex flex-wrap items-center justify-center gap-6 py-2 sm:gap-8">
          <div className="grid size-40 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${donut})` }} role="img" aria-label={`${modeTotal} phiên theo hình thức`}>
            <div className="grid size-24 place-content-center rounded-full bg-white text-center shadow-inner"><strong className="text-2xl font-bold tracking-tight text-[#0F172A]">{modeTotal.toLocaleString()}</strong><span className="text-[11px] text-[#64748B]">{t("dashboard.chart.sessions")}</span></div>
          </div>
          <ul className="min-w-40 flex-1 space-y-2.5">
            {modes.map(({ key, label, count, color, Icon }) => <li key={key}>
              <Link href={modeHref(key)} className="group flex items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-[#F8FAFC]">
                <Icon className="size-4 shrink-0" style={{ color }} />
                <span className="flex-1 text-xs font-semibold text-[#334155]">{label}</span>
                <span className="text-right"><span className="block text-xs font-bold tabular-nums text-[#0F172A]">{modeTotal ? Math.round(count / modeTotal * 100) : 0}%</span><span className="text-[10px] tabular-nums text-[#64748B]">{count.toLocaleString()}</span></span>
              </Link>
            </li>)}
          </ul>
        </div> : <AdminEmptyState title={t("dashboard.chart.emptyModes")} description={t("dashboard.chart.emptyModesSub")} />}
      </section>
    </div>
  );
}
