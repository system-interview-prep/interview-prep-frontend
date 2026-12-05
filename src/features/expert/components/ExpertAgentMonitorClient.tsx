"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Activity, AlertTriangle, ArrowRight, Clock3, FileQuestion, RefreshCw, Signal } from "lucide-react";
import { questionBankApi, type WorkSummary } from "@features/admin/services/questionBank.service";
import { agentMonitorApi, type AgentLiveBoard, type AgentLiveSession } from "@features/expert/services/agentMonitor.service";

const number = (value: number | undefined) => new Intl.NumberFormat("vi-VN").format(value ?? 0);
const elapsed = (ms: number | null) => {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

function stepLabel(session: AgentLiveSession): string {
  const values: Record<string, string> = {
    planning: "Lập kế hoạch",
    selecting: "Chọn câu hỏi",
    not_started: "Chuẩn bị phiên",
    interviewing: session.step.state === "processing" ? "Đang xử lý câu trả lời" : session.step.state === "waiting_answer" ? "Đang chờ phản hồi" : "Đang phỏng vấn",
    grading: "Đang chấm điểm",
    grading_failed: "Chấm điểm gặp lỗi",
    finished: "Đã kết thúc",
  };
  return values[session.step.step] ?? session.step.step;
}

function modeLabel(mode: string | null) {
  const value = (mode ?? "").toLowerCase();
  return value === "video" || value === "call" ? "Video" : value === "voice" ? "Giọng nói" : "Chat";
}

function StatCard({ title, value, detail, Icon, tone = "blue" }: { title: string; value: number; detail: string; Icon: typeof Activity; tone?: "blue" | "red" | "violet" | "amber" }) {
  const colors = {
    blue: "bg-blue-50 text-blue-700",
    red: "bg-red-50 text-red-700",
    violet: "bg-violet-50 text-violet-700",
    amber: "bg-amber-50 text-amber-700",
  };
  return (
    <section className="rounded-2xl border border-[#E3E9F5] bg-white p-4 shadow-[0_2px_10px_rgba(20,36,75,0.03)] sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-xs font-medium text-[#607096]">{title}</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14244B]">{number(value)}</p><p className="mt-1 text-[11px] text-[#7B89A5]">{detail}</p></div>
        <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${colors[tone]}`}><Icon size={18} /></span>
      </div>
    </section>
  );
}

function SessionRow({ session }: { session: AgentLiveSession }) {
  const attention = session.attention || session.errors > 0;
  return (
    <Link href={`/expert/agent-monitor/${encodeURIComponent(session.id)}`} className="grid gap-2 border-t border-[#EDF1F8] px-4 py-3 transition-colors hover:bg-[#F8FAFE] sm:grid-cols-[minmax(110px,1fr)_minmax(100px,1fr)_minmax(140px,1.3fr)_100px_110px] sm:items-center sm:px-5">
      <span className="font-mono text-xs font-semibold text-[#204195]">{session.id.slice(0, 12)}</span>
      <span className="truncate text-xs text-[#33446B]">{session.jobTitle || "Chưa có vị trí"}</span>
      <span className="flex min-w-0 items-center gap-2 text-xs text-[#14244B]"><Signal size={14} className={attention ? "shrink-0 text-red-600" : "shrink-0 text-emerald-600"} /><span className="truncate">{stepLabel(session)}</span></span>
      <span className="flex items-center gap-1.5 text-xs text-[#607096]"><Clock3 size={13} />{elapsed(session.elapsedMs)}</span>
      <span className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold ${attention ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{attention ? "Cần chú ý" : "Bình thường"}</span>
      <span className="text-[11px] text-[#8290AA] sm:col-span-5">{modeLabel(session.mode)} · {session.turns.answered}/{session.turns.total} lượt · {session.errors} lỗi · {session.warnings} cảnh báo</span>
    </Link>
  );
}

export default function ExpertAgentMonitorClient() {
  const [board, setBoard] = useState<AgentLiveBoard | null>(null);
  const [work, setWork] = useState<WorkSummary | null>(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const [liveResult, workResult] = await Promise.allSettled([agentMonitorApi.live(), questionBankApi.workSummary()]);
    if (liveResult.status === "fulfilled") setBoard(liveResult.value);
    if (workResult.status === "fulfilled") setWork(workResult.value.data);
    setError(liveResult.status === "rejected");
    setRefreshing(false);
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 7000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const counts = board?.counts;
  const queueCount = work?.buckets.review ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div><p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#607096]">Trung tâm chuyên gia</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-[#14244B]">Giám sát Agent phỏng vấn</h1><p className="mt-1 max-w-2xl text-sm text-[#607096]">Theo dõi tiến trình và chất lượng Agent. Thông tin ứng viên được ẩn trong màn hình này.</p></div>
        <button type="button" onClick={() => void refresh()} disabled={refreshing} className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-[#DCE4F3] bg-white px-3.5 py-2 text-xs font-semibold text-[#33446B] hover:bg-[#F8FAFC] disabled:opacity-60 sm:self-auto"><RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />Làm mới</button>
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">Chưa tải được bảng theo dõi Agent. Hãy thử làm mới.</div>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Phiên Agent cần theo dõi" value={counts?.all ?? 0} detail="Đang chạy hoặc mới kết thúc bất thường" Icon={Activity} />
        <StatCard title="Cần chuyên gia chú ý" value={counts?.attention ?? 0} detail="Lỗi, chờ lâu hoặc kết thúc bất thường" Icon={AlertTriangle} tone="red" />
        <StatCard title="Đang chấm báo cáo" value={counts?.grading ?? 0} detail={`${number(counts?.preparing)} phiên đang chuẩn bị`} Icon={Clock3} tone="violet" />
        <StatCard title="Câu hỏi chờ chuyên gia review" value={queueCount} detail={`${number(work?.generatedInReview)} câu AI đề xuất đang chờ review`} Icon={FileQuestion} tone="amber" />
      </div>

      <section className="overflow-hidden rounded-2xl border border-[#E3E9F5] bg-white shadow-[0_2px_10px_rgba(20,36,75,0.03)]">
        <div className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div><h2 className="text-sm font-bold text-[#14244B]">Phiên Agent đang hoạt động</h2><p className="mt-1 text-xs text-[#7887A4]">Tự cập nhật mỗi 7 giây · chỉ hiển thị mã phiên, không hiển thị tên/email ứng viên</p></div>
          <Link href="/expert/question-bank" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#204195] hover:underline">Mở ngân hàng câu hỏi <ArrowRight size={13} /></Link>
        </div>
        <div className="hidden grid-cols-[minmax(110px,1fr)_minmax(100px,1fr)_minmax(140px,1.3fr)_100px_110px] gap-2 border-y border-[#EDF1F8] bg-[#F8FAFC] px-5 py-2.5 text-[10px] font-bold uppercase tracking-wide text-[#7B89A5] sm:grid"><span>Mã phiên</span><span>Vị trí</span><span>Agent đang làm</span><span>Thời gian</span><span>Tình trạng</span></div>
        {board ? board.sessions.length ? <div>{board.sessions.map((session) => <SessionRow key={session.id} session={session} />)}</div> : <div className="px-5 py-12 text-center"><Activity className="mx-auto text-[#A7B3C9]" size={26} /><p className="mt-3 text-sm font-semibold text-[#33446B]">Không có phiên cần theo dõi</p><p className="mt-1 text-xs text-[#7B89A5]">Phiên đã hoàn tất bình thường sẽ không nằm trong bảng hoạt động.</p></div> : <div className="space-y-2 p-5">{[0, 1, 2].map((item) => <div key={item} className="h-12 animate-pulse rounded-xl bg-[#F1F4F9]" />)}</div>}
      </section>
    </div>
  );
}
