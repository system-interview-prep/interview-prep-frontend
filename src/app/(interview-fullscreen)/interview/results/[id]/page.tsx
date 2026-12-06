"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ProcessStatus } from "@components/shared/ProcessSteps";
import {
  interviewReportApi,
  type EvaluationReport,
} from "@/features/interview/services/interviewReport.service";
import { interviewChatApi, type ChatMessage } from "@/features/interview/services/interviewChat.service";
import {
  interviewRuntimeApi,
  type InterviewRuntimeSession,
} from "@/features/interview/services/interviewRuntime.service";
import InterviewReportView, { type ReflectionState } from "@/features/interview/components/InterviewReportView";
import { canGradeNow, nextStep, pollDelayMs, type EvaluationStatus } from "@/features/interview/reportPolling";
import { useLanguage } from "@/i18n/LanguageProvider";
import { fmt } from "@/i18n/format";
import { systemFeedbackApi } from "@/lib/apiClient";
import { SystemFeedbackDialog, type FeedbackContext } from "@features/user-dashboard/components/SystemFeedbackDialog";

type PageState =
  | { kind: "loading" }
  /** Grading runs on the worker; the page polls. `retryAt` after a transient failure. */
  | { kind: "evaluating"; since: number; retryAt: string | null }
  | { kind: "ready" }
  // title/body are i18n keys, translated at render time.
  | { kind: "no-report"; title: string; body: string; canRegrade?: boolean }
  | { kind: "error"; title: string; body: string; code: ErrorCode };

type ErrorCode = "notFound" | "notEnded" | "busy" | "failed" | "auth" | "generic" | "missingId";

function statusOf(err: unknown): number | undefined {
  return (err as { response?: { status?: number } })?.response?.status;
}

function errorKeys(name: ErrorCode): { title: string; body: string; code: ErrorCode } {
  return { title: `report.page.err.${name}.title`, body: `report.page.err.${name}.body`, code: name };
}

/** Turn backend/network failures into a sentence the candidate can act on (as i18n keys). */
function friendlyError(err: unknown): { title: string; body: string; code: ErrorCode } {
  const status = statusOf(err);
  if (status === 404) return errorKeys("notFound");
  if (status === 409) return errorKeys("notEnded");
  if (status === 503) return errorKeys("busy");
  if (status === 401) return errorKeys("auth");
  return errorKeys("generic");
}

export default function InterviewResultsPage() {
  const { t, lang } = useLanguage();
  const router = useRouter();
  const routeParams = useParams();
  const searchParams = useSearchParams();
  const sessionId = (routeParams?.id as string) || searchParams.get("sessionId")?.trim() || "";

  const [state, setState] = useState<PageState>({ kind: "loading" });
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [session, setSession] = useState<InterviewRuntimeSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [reflection, setReflection] = useState<ReflectionState | null>(null);
  const [feedbackContexts, setFeedbackContexts] = useState<FeedbackContext[]>([]);
  const feedbackPromptRequested = useRef(false);
  // Whether this page already asked for grading: a status of NONE after that
  // is not a reason to ask again in a loop.
  const requestedRef = useRef(false);
  // applyStatus may ask for grading, and requestGrading applies the answer: the
  // ref breaks the cycle between the two callbacks.
  const requestGradingRef = useRef<(options?: { inline?: boolean }) => Promise<void>>(async () => undefined);

  const showReport = useCallback(async () => {
    try {
      setReport(await interviewReportApi.getEvaluation(sessionId));
      setState({ kind: "ready" });
    } catch (err) {
      setState({ kind: "error", ...friendlyError(err) });
    }
  }, [sessionId]);

  /** One status answer decides what the page shows next. */
  const applyStatus = useCallback(
    async (status: EvaluationStatus, since: number) => {
      const step = nextStep(status);
      switch (step.kind) {
        case "fetch-report":
          await showReport();
          return;
        case "wait":
          setState({ kind: "evaluating", since, retryAt: step.retryAt });
          return;
        case "failed":
          setState({ kind: "error", ...errorKeys("failed") });
          return;
        case "not-gradable": {
          const key = step.reason === "unreadable_transcript" ? "unreadable" : "nothing";
          setState({
            kind: "no-report",
            title: `report.page.noReport.notGradable.${key}.title`,
            body: `report.page.noReport.notGradable.${key}.body`,
            canRegrade: step.reason === "unreadable_transcript",
          });
          return;
        }
        default:
          if (requestedRef.current) {
            setState({ kind: "error", ...errorKeys("generic") });
            return;
          }
          await requestGradingRef.current();
      }
    },
    [showReport]
  );

  /** Ask the server for the report: it is returned at once, or grading is queued and the page waits. */
  const requestGrading = useCallback(
    async (options: { inline?: boolean } = {}) => {
      requestedRef.current = true;
      const since = Date.now();
      setState({ kind: "evaluating", since, retryAt: null });
      try {
        const result = await interviewReportApi.evaluateSession(sessionId, options);
        if (result.kind === "report") {
          setReport(result.report);
          setState({ kind: "ready" });
          return;
        }
        await applyStatus(result.status, since);
      } catch (err) {
        setState({ kind: "error", ...friendlyError(err) });
      }
    },
    [applyStatus, sessionId]
  );
  useEffect(() => {
    requestGradingRef.current = requestGrading;
  }, [requestGrading]);

  const load = useCallback(async () => {
    if (!sessionId) {
      setState({ kind: "error", ...errorKeys("missingId") });
      return;
    }
    setState({ kind: "loading" });

    // Side data never blocks the report: each failure only hides its block.
    const [sessionResult, runtimeResult, reflectionResult, reportResult] = await Promise.allSettled([
      interviewRuntimeApi.get(sessionId),
      interviewChatApi.getRuntime(sessionId),
      interviewReportApi.getReflection(sessionId),
      interviewReportApi.getEvaluation(sessionId),
    ]);
    const loadedSession = sessionResult.status === "fulfilled" ? sessionResult.value : null;
    const loadedRuntime = runtimeResult.status === "fulfilled" ? runtimeResult.value : null;
    const loadedMessages = loadedRuntime?.messages ?? null;
    setSession(loadedSession);
    setMessages(loadedMessages);
    setReflection(reflectionResult.status === "fulfilled" ? reflectionResult.value : null);

    if (reportResult.status === "fulfilled") {
      setReport(reportResult.value);
      setState({ kind: "ready" });
      return;
    }
    if (statusOf(reportResult.reason) !== 404) {
      setState({ kind: "error", ...friendlyError(reportResult.reason) });
      return;
    }

    // No report yet: only generate one when there is something to grade.
    const stageByTurn = new Map(
      (loadedRuntime?.turns ?? []).map((turn) => [turn.turnId, turn.stage ?? ""])
    );
    const scorableAnswers =
      loadedMessages?.filter((message) => {
        if (message.role !== "user" || message.messageType !== "CANDIDATE_ANSWER" || !message.turnId) {
          return false;
        }
        const stage = stageByTurn.get(message.turnId);
        return stage !== "WARM_UP" && stage !== "CLOSING";
      }).length ?? 0;
    // A session closed as "technical problem" can still hold real answers: only
    // treat it as a failed start when there is nothing to grade.
    if (loadedSession?.endReason === "TECHNICAL_FAILURE" && scorableAnswers === 0) {
      setState({
        kind: "no-report",
        title: "report.page.noReport.failedStart.title",
        body: "report.page.noReport.failedStart.body",
      });
      return;
    }
    if (loadedSession && !loadedSession.endedAt) {
      setState({
        kind: "no-report",
        title: "report.page.err.notEnded.title",
        body: "report.page.noReport.notEnded.body",
      });
      return;
    }
    if (!loadedRuntime) {
      setState({ kind: "error", ...friendlyError(runtimeResult.status === "rejected" ? runtimeResult.reason : null) });
      return;
    }
    if (scorableAnswers === 0) {
      setState({
        kind: "no-report",
        title: "report.page.noReport.noAnswers.title",
        body: "report.page.noReport.noAnswers.body",
      });
      return;
    }
    // Grading was queued when the session closed; ask where it stands before asking again.
    try {
      await applyStatus(await interviewReportApi.getEvaluationStatus(sessionId), Date.now());
    } catch {
      await requestGrading();
    }
  }, [applyStatus, requestGrading, sessionId]);

  // While the worker grades, poll the status: every 5 s, every 30 s after ten
  // minutes, never while the tab is hidden (and at once when it is shown again).
  useEffect(() => {
    if (state.kind !== "evaluating") return;
    const { since } = state;
    let active = true;
    let timer: number | null = null;
    const poll = async () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        timer = window.setTimeout(() => void poll(), pollDelayMs(Date.now() - since));
        return;
      }
      try {
        const status = await interviewReportApi.getEvaluationStatus(sessionId);
        if (!active) return;
        if (status.status === "PENDING" || (status.status === "FAILED" && !status.permanent)) {
          // Still waiting: keep the page's own clock, refresh the retry time.
          setState((prev) =>
            prev.kind === "evaluating" && prev.retryAt === status.nextRetryAt
              ? prev
              : { kind: "evaluating", since, retryAt: status.nextRetryAt }
          );
          timer = window.setTimeout(() => void poll(), pollDelayMs(Date.now() - since));
          return;
        }
        await applyStatus(status, since);
      } catch {
        if (!active) return;
        timer = window.setTimeout(() => void poll(), pollDelayMs(Date.now() - since));
      }
    };
    timer = window.setTimeout(() => void poll(), pollDelayMs(Date.now() - since));
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        if (timer !== null) window.clearTimeout(timer);
        void poll();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [applyStatus, sessionId, state]);

  // Grading is one request, so these phases are time-based captions, not real progress.
  const [evalStage, setEvalStage] = useState(0);
  useEffect(() => {
    if (state.kind !== "evaluating") return;
    const timers = [
      window.setTimeout(() => setEvalStage(1), 4000),
      window.setTimeout(() => setEvalStage(2), 12000),
    ];
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      setEvalStage(0);
    };
  }, [state.kind]);

  // Offer "grade now" once the wait has been long (the worker may be down).
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    if (state.kind !== "evaluating") return;
    const { since } = state;
    const check = () => setLongWait(canGradeNow(Date.now() - since));
    // The first check runs off the render path (a new wait starts "short").
    const first = window.setTimeout(check, 0);
    const timer = window.setInterval(check, 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [state]);

  useEffect(() => {
    // Data fetch on mount; state updates happen after awaits.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (state.kind !== "ready" || !report || feedbackPromptRequested.current) return;
    feedbackPromptRequested.current = true;
    const matchingRunId = typeof window !== "undefined"
      ? window.sessionStorage.getItem(`systemFeedback:matching:${sessionId}`) ?? undefined
      : undefined;
    void systemFeedbackApi.interviewCompletePrompt(sessionId, matchingRunId)
      .then(({ data }) => {
        if (!data.shouldPrompt) return;
        const next: FeedbackContext[] = [{
          contextType: "interview",
          contextId: sessionId,
          title: t("systemFeedback.interviewHeading"),
        }];
        if (data.includeMatching && matchingRunId) {
          next.unshift({
            contextType: "matching",
            contextId: matchingRunId,
            title: t("systemFeedback.matchingHeading"),
          });
        }
        setFeedbackContexts(next);
      })
      .catch(() => undefined);
  }, [report, sessionId, state.kind, t]);

  const saveReflection = useCallback(
    async (next: { selfRatings: Record<string, number>; takeaway: string | null }) => {
      try {
        setReflection(await interviewReportApi.saveReflection(sessionId, next));
        return true;
      } catch {
        return false;
      }
    },
    [sessionId]
  );

  const retryTime = (value: string | null) => {
    if (!value) return null;
    const at = new Date(value);
    return Number.isNaN(at.getTime())
      ? null
      : at.toLocaleTimeString(lang === "vi" ? "vi-VN" : "en-US", { hour: "2-digit", minute: "2-digit" });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F7FB] font-sans text-[#14244B] print:min-h-0 print:bg-white">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E3E8F2] bg-white/95 px-4 backdrop-blur-md sm:px-8 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard"
            className="flex size-9 items-center justify-center rounded-xl bg-[#F5F7FB] text-[#607096] ring-1 ring-[#DCE4F3] transition hover:bg-[#EAF0FD] hover:text-[#14244B]"
            title={t("report.page.backAria")}
            aria-label={t("report.page.backAria")}
          >
            <ArrowLeft className="size-4" />
          </Link>
          <span className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center overflow-hidden rounded-xl border border-[#DCE4F3] bg-white"><img src="/logo.jpg" alt="Intervia" className="h-full w-full object-cover" /></span>
            <span className="font-display text-lg font-semibold tracking-tight text-[#14244B]">Intervia</span>
          </span>
          <span className="hidden text-sm text-[#607096] sm:inline">· {t("report.page.badge")}</span>
        </div>

        <div className="flex items-center gap-2">
          {state.kind === "ready" ? (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center rounded-xl bg-white px-4 text-xs font-semibold text-[#14244B] ring-1 ring-[#DCE4F3] transition hover:bg-[#EEF2FD]"
            >
              {t("report.page.print")}
            </button>
          ) : (
            <Link
              href="/interview/select"
              className="inline-flex h-9 items-center rounded-xl bg-[#204195] px-4 text-xs font-semibold text-white transition hover:bg-[#183275]"
            >
              {t("report.page.continue")}
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 py-5 sm:py-8 print:py-0">
        {state.kind === "loading" || state.kind === "evaluating" ? (
          <div className="mx-auto max-w-md px-4 py-24 text-center" role="status" aria-live="polite">
            <h2 className="mt-5 font-display text-lg font-bold text-[#14244B]">
              {state.kind === "evaluating" ? t("report.page.evaluating") : t("report.page.loading")}
            </h2>
            {state.kind === "evaluating" && (
              <>
                <p className="mt-2 text-sm leading-relaxed text-[#607096]">{t("report.page.evaluatingBody")}</p>
                <p className="mt-2 text-sm font-semibold leading-relaxed text-[#14244B]">{t("report.page.waiting.canLeave")}</p>
                {retryTime(state.retryAt) ? (
                  <p className="mt-2 text-sm leading-relaxed text-[#8A5A00]">
                    {fmt(t("report.page.waiting.retryAt"), { time: retryTime(state.retryAt) ?? "" })}
                  </p>
                ) : null}
                <ProcessStatus
                  className="mt-6 text-left"
                  phases={["step1", "step2", "step3"].map((step) => t(`uxInterview.report.eval.${step}`))}
                  activeIndex={evalStage}
                  message={t("uxInterview.report.eval.note")}
                />
                {longWait ? (
                  <div className="mt-6 space-y-3">
                    <p className="text-sm leading-relaxed text-[#607096]">{t("report.page.waiting.long")}</p>
                    <button
                      type="button"
                      onClick={() => void requestGrading({ inline: true })}
                      className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
                    >
                      {t("report.page.waiting.gradeNow")}
                    </button>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : state.kind === "error" || state.kind === "no-report" ? (
          <div className="mx-4 my-16 max-w-lg space-y-4 rounded-2xl bg-white p-5 text-center ring-1 ring-[#DCE4F3] sm:mx-auto sm:p-6">
            <h3 className="font-display text-lg font-bold text-[#14244B]">{t(state.title)}</h3>
            <p className="text-sm leading-relaxed text-[#607096]">{t(state.body)}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {((state.kind === "error" && (state.code === "generic" || state.code === "busy" || state.code === "failed"))
                || (state.kind === "no-report" && state.canRegrade)) && (
                <>
                  <button
                    type="button"
                    onClick={() => void requestGrading()}
                    className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
                  >
                    {t("report.page.regrade")}
                  </button>
                  <button
                    type="button"
                    onClick={() => void load()}
                    className="inline-flex h-10 items-center rounded-xl bg-[#F7F9FD] px-5 text-sm font-semibold text-[#14244B] transition hover:bg-[#EEF2FD]"
                  >
                    {t("report.page.reload")}
                  </button>
                </>
              )}
              {state.kind === "error" && state.code === "notEnded" && (
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
                >
                  {t("report.page.reload")}
                </button>
              )}
              {state.kind === "error" && state.code === "auth" && (
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
                >
                  {t("room.results.login")}
                </Link>
              )}
              {state.kind === "error" && (state.code === "notFound" || state.code === "missingId") && (
                <Link
                  href="/dashboard/history"
                  className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white transition hover:bg-[#183275]"
                >
                  {t("room.results.history")}
                </Link>
              )}
              {state.kind === "no-report" && session && !session.endedAt && (
                <Link
                  href={`/interview/room/${encodeURIComponent(sessionId)}`}
                  className="inline-flex h-10 items-center rounded-xl bg-[#204195] px-6 text-sm font-semibold text-white hover:bg-[#183275]"
                >
                  {t("report.page.backToRoom")}
                </Link>
              )}
              <Link
                href="/interview/select"
                className="inline-flex h-10 items-center rounded-xl bg-[#F7F9FD] px-5 text-sm font-semibold text-[#14244B] hover:bg-[#EEF2FD]"
              >
                {t("report.page.newSession")}
              </Link>
            </div>
          </div>
        ) : report ? (
          <InterviewReportView
            report={report}
            onBack={() => router.push("/dashboard")}
            session={session}
            messages={messages}
            reflection={reflection}
            onSaveReflection={saveReflection}
          />
        ) : null}
      </main>
      <SystemFeedbackDialog
        open={feedbackContexts.length > 0}
        contexts={feedbackContexts}
        onClose={() => {
          setFeedbackContexts([]);
          if (typeof window !== "undefined") {
            window.sessionStorage.removeItem(`systemFeedback:matching:${sessionId}`);
          }
        }}
      />
    </div>
  );
}
