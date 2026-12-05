"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, AlertTriangle, Clock3, RefreshCw } from "lucide-react";
import { agentMonitorApi, type AgentPipeline } from "@features/expert/services/agentMonitor.service";

const STAGE_LABELS: Record<string, string> = {
  created: "Tạo phiên", entry: "Kiểm tra đầu vào", plan: "Lập kế hoạch", questions: "Chọn câu hỏi",
  interview: "Agent phỏng vấn", evaluation: "Đánh giá câu trả lời", report: "Tạo báo cáo",
};
const STATUS: Record<string, string> = { done: "Hoàn tất", running: "Đang chạy", error: "Lỗi", pending: "Đang chờ", skipped: "Bỏ qua" };
const clock = (ms?: number | null) => ms == null ? "—" : `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
const stamp = (value?: string | null) => value ? new Date(value).toLocaleString("vi-VN") : "—";

export default function ExpertAgentSessionClient({ sessionId }: { sessionId: string }) {
  const [pipeline, setPipeline] = useState<AgentPipeline | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      setPipeline(await agentMonitorApi.session(sessionId));
      setError(false);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 7000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-white" />;
  if (!pipeline) return <div className="rounded-2xl border border-red-200 bg-white p-6"><p role="alert" className="text-sm font-semibold text-red-700">{error ? "Không tải được phiên Agent hoặc phiên không tồn tại." : "Không tìm thấy phiên."}</p><Link href="/expert/dashboard" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#204195]"><ArrowLeft size={15} />Về giám sát Agent</Link></div>;

  const session = pipeline.session;
  return (
    <div className="space-y-5">
      <Link href="/expert/dashboard" className="inline-flex items-center gap-2 text-xs font-semibold text-[#526486] hover:text-[#204195]"><ArrowLeft size={14} />Quay lại giám sát Agent</Link>
      <div className="flex flex-col gap-3 rounded-2xl border border-[#E3E9F5] bg-white p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7B89A5]">Theo dõi phiên AI</p><h1 className="mt-1 break-all font-mono text-xl font-bold text-[#14244B]">{session.id}</h1><p className="mt-2 text-xs text-[#607096]">{session.mode || "—"} · {session.status || "—"} · {session.locale || "—"} · {session.durationMinutes ?? "—"} phút</p></div>
        <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-[#DCE4F3] px-3 py-2 text-xs font-semibold text-[#33446B] hover:bg-[#F8FAFC] disabled:opacity-60"><RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />Làm mới</button>
      </div>
      {error && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">Không cập nhật được dữ liệu mới; đang giữ thông tin đã tải gần nhất.</div>}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <section className="rounded-2xl border border-[#E3E9F5] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-sm font-bold text-[#14244B]">Các bước của Agent</h2><p className="mt-1 text-xs text-[#7B89A5]">Phiên bắt đầu {stamp(session.startedAt)}</p></div><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${pipeline.live ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{pipeline.live ? "Đang hoạt động" : "Đã kết thúc"}</span></div>
          <ol className="mt-5 space-y-3">
            {pipeline.stages.map((stage, index) => {
              const tone = stage.status === "error" ? "border-red-200 bg-red-50" : stage.status === "running" ? "border-blue-200 bg-blue-50" : stage.status === "done" ? "border-emerald-200 bg-emerald-50" : "border-[#E8EDF5] bg-[#FAFBFD]";
              return <li key={`${stage.key}-${index}`} className={`flex items-center justify-between gap-4 rounded-xl border px-3.5 py-3 ${tone}`}><div><p className="text-xs font-semibold text-[#243556]">{STAGE_LABELS[stage.key] ?? stage.key}</p><p className="mt-1 text-[11px] text-[#71809D]">{stamp(stage.startedAt)}{stage.endedAt ? ` · ${clock(stage.durationMs)}` : ""}</p></div><span className="text-[11px] font-semibold text-[#526486]">{STATUS[stage.status] ?? stage.status}</span></li>;
            })}
          </ol>
          {pipeline.liveState && <p className="mt-4 flex items-center gap-2 text-xs text-[#526486]"><Clock3 size={14} />Trạng thái hiện tại: {pipeline.liveState.state || "đang xử lý"}{pipeline.liveState.since ? ` · từ ${stamp(pipeline.liveState.since)}` : ""}</p>}
        </section>

        <section className="space-y-4">
          <div className="rounded-2xl border border-[#E3E9F5] bg-white p-5">
            <h2 className="text-sm font-bold text-[#14244B]">Tín hiệu vận hành</h2>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#F7F9FD] p-3"><p className="text-[#71809D]">Lượt hỏi</p><p className="mt-1 font-bold text-[#243556]">{pipeline.turnCounts.gradable}/{pipeline.turnCounts.total}</p></div>
              <div className="rounded-xl bg-[#F7F9FD] p-3"><p className="text-[#71809D]">Lỗi model</p><p className={`mt-1 font-bold ${(pipeline.ai?.errors ?? 0) ? "text-red-700" : "text-[#243556]"}`}>{pipeline.ai?.errors ?? 0}</p></div>
              <div className="rounded-xl bg-[#F7F9FD] p-3"><p className="text-[#71809D]">Độ trễ P95</p><p className="mt-1 font-bold text-[#243556]">{pipeline.ai?.p95Ms == null ? "—" : `${pipeline.ai.p95Ms} ms`}</p></div>
              <div className="rounded-xl bg-[#F7F9FD] p-3"><p className="text-[#71809D]">Job đánh giá</p><p className="mt-1 font-bold text-[#243556]">{pipeline.evaluation?.job?.status || "Chưa có"}</p></div>
            </div>
            {pipeline.voice && <p className="mt-3 text-[11px] text-[#71809D]">Lỗi voice: {pipeline.voice.coreFailures ?? 0} · TTS fallback: {pipeline.voice.ttsFallback ?? 0} · STT không nghe rõ: {pipeline.voice.notHeard ?? 0}</p>}
          </div>
          <div className="rounded-2xl border border-[#E3E9F5] bg-white p-5">
            <div className="flex items-start gap-2"><AlertTriangle size={16} className={pipeline.warnings.length ? "mt-0.5 shrink-0 text-amber-600" : "mt-0.5 shrink-0 text-emerald-600"} /><div><h2 className="text-sm font-bold text-[#14244B]">Cảnh báo Agent</h2><p className="mt-1 text-xs text-[#71809D]">{pipeline.warnings.length ? `${pipeline.warnings.length} dấu hiệu cần xem` : "Chưa ghi nhận cảnh báo"}</p></div></div>
            {pipeline.warnings.length > 0 && <ul className="mt-3 space-y-2">{pipeline.warnings.slice(-6).reverse().map((warning, index) => <li key={warning.id ?? index} className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-950"><b>{warning.event || "Sự kiện"}</b> · {warning.stage || ""} · {stamp(warning.at)}</li>)}</ul>}
          </div>
        </section>
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#E3E9F5] bg-white">
        <div className="flex flex-col gap-2 p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6"><div><h2 className="text-sm font-bold text-[#14244B]">Câu Agent đã chọn</h2><p className="mt-1 text-xs text-[#71809D]">Chỉ xem câu hỏi, trạng thái lượt và kết quả chấm; không hiển thị câu trả lời ứng viên.</p></div><Link href="/expert/question-bank" className="text-xs font-semibold text-[#204195] hover:underline">Mở Question Bank</Link></div>
        {pipeline.turns.length ? <div className="divide-y divide-[#EDF1F8]">{pipeline.turns.map((turn) => <article key={turn.turnId} className="px-5 py-4 sm:px-6"><div className="flex flex-wrap items-center gap-2 text-[11px] text-[#71809D]"><span className="font-semibold text-[#33446B]">Lượt {turn.turnIndex}</span><span>{turn.stage || "Câu hỏi chính"}</span><span>·</span><span>{turn.difficulty || "Độ khó chưa ghi"}</span><span>·</span><span>{turn.source || "Question Bank"}</span>{turn.status && <span className="rounded-full bg-[#F1F4F9] px-2 py-0.5">{turn.status}</span>}</div><p className="mt-2 text-sm leading-6 text-[#243556]">{turn.questionText || "Chưa có nội dung câu hỏi"}</p>{turn.grade && <p className="mt-2 text-xs font-semibold text-[#526486]">Điểm Agent: {turn.grade.score ?? "—"} · {turn.grade.outcome || "Chưa có kết luận"}</p>}</article>)}</div> : <p className="px-6 pb-6 text-xs text-[#71809D]">Chưa có lượt câu hỏi được lưu.</p>}
      </section>
    </div>
  );
}
