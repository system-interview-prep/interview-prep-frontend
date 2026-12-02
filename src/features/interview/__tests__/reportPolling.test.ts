import { describe, expect, it } from "vitest";
import { canGradeNow, nextStep, pollDelayMs, POLL_MS, SLOW_AFTER_MS, SLOW_POLL_MS, type EvaluationStatus } from "../reportPolling";

function status(overrides: Partial<EvaluationStatus>): EvaluationStatus {
  return { status: "NONE", permanent: false, reason: null, attempt: 0, nextRetryAt: null, ...overrides };
}

describe("report polling", () => {
  it("polls every 5 s, then every 30 s after ten minutes, when it also offers to grade now", () => {
    expect(pollDelayMs(0)).toBe(POLL_MS);
    expect(pollDelayMs(SLOW_AFTER_MS - 1)).toBe(POLL_MS);
    expect(pollDelayMs(SLOW_AFTER_MS)).toBe(SLOW_POLL_MS);
    expect(canGradeNow(SLOW_AFTER_MS - 1)).toBe(false);
    expect(canGradeNow(SLOW_AFTER_MS)).toBe(true);
  });

  it("fetches the report once graded and keeps waiting while the worker is on it", () => {
    expect(nextStep(status({ status: "GRADED" }))).toEqual({ kind: "fetch-report" });
    expect(nextStep(status({ status: "PENDING", attempt: 1 }))).toEqual({ kind: "wait", retryAt: null, attempt: 1 });
  });

  it("a transient failure is the worker's own retry: wait, showing when; a permanent one is final", () => {
    const transient = status({ status: "FAILED", reason: "transient", attempt: 2, nextRetryAt: "2026-11-28T10:00:00Z" });
    expect(nextStep(transient)).toEqual({ kind: "wait", retryAt: "2026-11-28T10:00:00Z", attempt: 2 });
    const permanent = status({ status: "FAILED", permanent: true, reason: "attempts_exhausted" });
    expect(nextStep(permanent)).toEqual({ kind: "failed", reason: "attempts_exhausted" });
  });

  it("not gradable says why, and an unknown reason reads as nothing to grade", () => {
    expect(nextStep(status({ status: "NOT_GRADABLE", reason: "unreadable_transcript" }))).toEqual({
      kind: "not-gradable", reason: "unreadable_transcript",
    });
    expect(nextStep(status({ status: "NOT_GRADABLE", reason: "whatever" }))).toEqual({
      kind: "not-gradable", reason: "nothing_to_grade",
    });
  });

  it("no job yet means the page asks for one", () => {
    expect(nextStep(status({ status: "NONE" }))).toEqual({ kind: "request" });
  });
});
