/**
 * How the report page waits for background grading (core: jobs/evaluation_job.py).
 *
 * Grading runs on a worker once the session closes; the page only asks where
 * it stands (`GET /evaluation/status`) and shows the report when it exists.
 * The candidate may leave: the bell rings when the report is ready.
 */

export type EvaluationStatusKind = "NONE" | "PENDING" | "GRADED" | "FAILED" | "NOT_GRADABLE";

export type EvaluationStatus = {
  status: EvaluationStatusKind;
  permanent: boolean;
  /** nothing_to_grade · unreadable_transcript · transient · rejected · attempts_exhausted · dispatch_exhausted */
  reason: string | null;
  attempt: number | null;
  nextRetryAt: string | null;
  sessionStatus?: string | null;
};

/** Poll every 5 s; after 10 minutes of waiting, every 30 s. */
export const POLL_MS = 5_000;
export const SLOW_POLL_MS = 30_000;
export const SLOW_AFTER_MS = 10 * 60_000;

export function pollDelayMs(waitedMs: number): number {
  return waitedMs >= SLOW_AFTER_MS ? SLOW_POLL_MS : POLL_MS;
}

/** After this long the page offers "grade now" (the worker may be down). */
export function canGradeNow(waitedMs: number): boolean {
  return waitedMs >= SLOW_AFTER_MS;
}

export type NextStep =
  | { kind: "fetch-report" }
  | { kind: "wait"; retryAt: string | null; attempt: number }
  | { kind: "failed"; reason: string | null }
  | { kind: "not-gradable"; reason: "nothing_to_grade" | "unreadable_transcript" }
  | { kind: "request" };

/** What the page does with one status answer. */
export function nextStep(status: EvaluationStatus): NextStep {
  switch (status.status) {
    case "GRADED":
      return { kind: "fetch-report" };
    case "PENDING":
      return { kind: "wait", retryAt: null, attempt: status.attempt ?? 0 };
    case "FAILED":
      // A transient failure is retried by the worker itself: keep waiting.
      return status.permanent
        ? { kind: "failed", reason: status.reason }
        : { kind: "wait", retryAt: status.nextRetryAt, attempt: status.attempt ?? 0 };
    case "NOT_GRADABLE":
      return {
        kind: "not-gradable",
        reason: status.reason === "unreadable_transcript" ? "unreadable_transcript" : "nothing_to_grade",
      };
    default:
      return { kind: "request" };
  }
}
