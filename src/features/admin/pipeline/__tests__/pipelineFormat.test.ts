import { describe, expect, it } from "vitest";
import { aiPipelineVi } from "@/i18n/dicts/aiPipeline.dict";
import type { SessionPipeline, TurnExchange } from "../services/pipeline.service";
import {
  clock,
  difficultyReason,
  entryReason,
  eventDetail,
  exchangeHasWarning,
  exchangeReasons,
  formatMs,
  formatUsd,
  notableSpeechChecks,
  percentText,
  pollInterval,
  purposeKey,
  purposeLabel,
  decisionRuleLabel,
  flagLabel,
  langfuseTraceUrl,
  speechCheckLabel,
  speechReasonLabel,
  speechSourceLabel,
} from "../utils/pipelineFormat";

const dict: Record<string, string> = {
  ...aiPipelineVi,
  "adminPlan.difficulty.advanced": "Nâng cao",
  "adminPlan.difficulty.intermediate": "Trung bình",
};
const t = (key: string) => dict[key] ?? key;

const policy = { minMatchPercent: 0, lowFitPercent: 40, challengePercent: 70, blockNotEligible: false };
const entry = (over: Partial<SessionPipeline["entry"]>): SessionPipeline["entry"] => ({
  matchPercent: 74,
  fitBand: "strong",
  eligibility: "eligible",
  matchingDecision: "MATCH",
  warnings: [],
  practiceTier: "challenge",
  blocked: false,
  blockedReason: null,
  policy,
  ...over,
});

const exchange = (over: Partial<TurnExchange>): TurnExchange => ({
  at: null,
  action: "NEXT_QUESTION",
  stage: "DEEP_DIVE",
  intent: "ANSWER",
  sufficiency: "SUFFICIENT",
  missingAspect: null,
  probeKind: null,
  preScore: null,
  ackSource: "llm",
  ackReason: null,
  generatedBy: null,
  repeatsRecent: false,
  hardAnswerTimeout: false,
  answerChars: null,
  interviewer: null,
  coreMs: null,
  modality: "VOICE",
  ...over,
});

describe("formatting", () => {
  it("formats durations at every scale", () => {
    expect(formatMs(null)).toBe("—");
    expect(formatMs(820)).toBe("820 ms");
    expect(formatMs(3140)).toBe("3.1 s");
    expect(formatMs(42_000)).toBe("42 s");
    expect(formatMs(125_000)).toBe("2 min 05 s");
  });

  it("formats rates with their denominator in mind", () => {
    expect(percentText({ count: 0, total: 0, rate: null })).toBe("—");
    expect(percentText({ count: 1, total: 8, rate: 0.125 })).toBe("12.5%");
  });

  it("prints clock time and tolerates bad input", () => {
    expect(clock("not a date")).toBe("—");
    expect(clock(new Date(2026, 9, 19, 9, 5, 7).toISOString())).toBe("09:05:07");
  });

  it("polls only live sessions", () => {
    expect(pollInterval({ live: true })).toBe(4000);
    expect(pollInterval({ live: false })).toBeNull();
    expect(pollInterval(null)).toBeNull();
  });
});

describe("reasons", () => {
  it("explains the practice tier with the thresholds", () => {
    expect(entryReason(entry({}), t)).toBe("Mức Thử thách vì điểm 74% ≥ 70% và CV đủ điều kiện.");
    expect(entryReason(entry({ practiceTier: "basic", matchPercent: 25, warnings: ["match_low_fit"] }), t)).toBe(
      "Mức Cơ bản vì điểm 25% dưới 40%.",
    );
    expect(entryReason(entry({ practiceTier: "basic", warnings: ["match_not_eligible"] }), t)).toContain("yêu cầu bắt buộc");
    expect(entryReason(entry({ practiceTier: "standard", matchPercent: 80 }), t)).toContain("chưa đạt yêu cầu bắt buộc");
    expect(entryReason(entry({ practiceTier: "standard", matchPercent: 55 }), t)).toContain("40–70%");
    expect(entryReason(entry({ blocked: true }), t)).toContain("Bị chặn");
    expect(entryReason(entry({ practiceTier: "standard", matchPercent: null }), t)).toContain("Chưa có điểm");
  });

  it("explains a difficulty change by tier", () => {
    expect(
      difficultyReason(
        { level: "advanced", jobLevel: "intermediate", fitAdjustment: { direction: "harder", reasons: [], matchPercent: 74 } },
        t,
      ),
    ).toBe("Nâng cao (JD: Trung bình, khó hơn một bậc vì mức Thử thách)");
    expect(difficultyReason({ level: "intermediate" }, t)).toBe("Trung bình");
    expect(difficultyReason(null, t)).toBeNull();
  });

  it("explains each interviewer decision", () => {
    expect(exchangeReasons(exchange({}), t)).toEqual(["Trả lời · đủ ý"]);
    const probe = exchangeReasons(
      exchange({ action: "PROBE", sufficiency: "INSUFFICIENT", probeKind: "gap", missingAspect: "cache invalidation" }),
      t,
    );
    expect(probe).toEqual(["Trả lời · chưa đủ ý", "Hỏi thêm vì thiếu ý: cache invalidation"]);
    expect(exchangeReasons(exchange({ action: "PROBE", probeKind: "deepen" }), t)[1]).toContain("đào sâu");
    const replaced = exchange({ ackSource: "fallback", ackReason: "parroting", generatedBy: "fixed_fallback" });
    expect(exchangeReasons(replaced, t)).toContain("Câu ghi nhận của AI bị thay: lặp lại lời ứng viên");
    expect(exchangeReasons(replaced, t)).toContain("Câu hỏi thêm dùng câu dự phòng");
    expect(exchangeHasWarning(replaced)).toBe(true);
    expect(exchangeHasWarning(exchange({}))).toBe(false);
    // Unknown codes are shown as they are rather than as a missing key.
    expect(exchangeReasons(exchange({ intent: "NEW_INTENT", sufficiency: null }), t)).toEqual(["NEW_INTENT"]);
  });
});

describe("AI call purposes", () => {
  it("names a call after the step that made it", () => {
    expect(purposeKey("interviews.interview_engine.InterviewCoreEngine._generate_probe_question")).toBe("probe");
    expect(purposeKey("interviews.spoken_questions.add_spoken_versions")).toBe("spoken");
    expect(purposeKey("interviews.evaluation_engine.InterviewEvaluationEngine._call_grader")).toBe("grade");
    expect(purposeKey("user_cvs.hybrid.HybridResumeParser.parse")).toBe("parseCv");
    expect(purposeKey("job_descriptions.hybrid.HybridJobParser.parse")).toBe("parseJd");
    expect(purposeKey("matching.embeddings")).toBe("embeddings");
    expect(purposeKey("something.unknown")).toBeNull();
    expect(purposeLabel("something.unknown", t)).toBe("something.unknown");
    expect(purposeLabel("matching.targeted_reparse.evidence_search", t)).toBe("Tìm bằng chứng trong CV");
  });

  it("names the agent, planner and matching judge calls", () => {
    expect(purposeKey("interviews.agent.decide")).toBe("decide");
    expect(purposeKey("interviews.agent.talker.backchannel")).toBe("backchannel");
    expect(purposeKey("interviews.response_generation.InterviewResponseMixin._generate_interviewer_line")).toBe(
      "interviewerLine",
    );
    expect(purposeKey("interviews.chat_runtime._generate_wrap_text")).toBe("wrapText");
    expect(purposeKey("interviews.agent.planner.p1_target_order")).toBe("planTargets");
    expect(purposeKey("interviews.agent.planner.p2_question_bank_tool_loop")).toBe("planPickQuestions");
    expect(purposeKey("interviews.agent.interviewer.spoken_question")).toBe("spoken");
    expect(purposeKey("matching.judge.entailment")).toBe("judgeEntailment");
    expect(purposeKey("matching.judge.numeric")).toBe("judgeNumeric");
    expect(purposeKey("cv.text_repair")).toBe("cvRepair");
  });

  it("marks speculative calls and still names them", () => {
    expect(purposeKey("speculative.interviews.agent.decide")).toBe("decide");
    expect(purposeLabel("speculative.interviews.agent.decide", t)).toBe(
      "Quyết định bước tiếp theo sau câu trả lời (chạy trước, có thể bỏ)",
    );
    expect(purposeLabel("speculative.something.unknown", t)).toBe("something.unknown (chạy trước, có thể bỏ)");
    expect(purposeLabel(null, t)).toBe("—");
  });

  it("summarises an event payload", () => {
    expect(
      eventDetail({
        id: 1,
        at: null,
        stage: "plan",
        event: "plan_failed",
        status: "error",
        turnIndex: null,
        durationMs: 10,
        payload: { error_type: "Timeout", error_message: "slow", other: 1 },
      }),
    ).toBe("error_type=Timeout · error_message=slow");
  });
});

describe("speech control", () => {
  it("names guard reasons in words, including topic-mode codes", () => {
    expect(speechReasonLabel("parroting", t)).toBe("nhại lại lời ứng viên");
    expect(speechReasonLabel("topic_not_from_answer", t)).toBe("chủ đề không lấy từ câu trả lời");
    expect(speechReasonLabel("NewReason", t)).toBe("NewReason");
    for (const code of ["hints_answer", "leading_question", "verdict_hint", "not_question", "unsupported_claim"]) {
      expect(speechReasonLabel(code, t)).not.toBe(code);
    }
    expect(speechCheckLabel({ kind: "probe", outcome: "reject", reason: "too_long" }, t)).toBe("Câu hỏi thêm: quá dài");
    expect(speechSourceLabel("pregenerated", t)).toBe("Bản nói soạn trước buổi");
    expect(speechSourceLabel(null, t)).toBe("Không rõ");
  });

  it("shows only non-pass checks and does not repeat the replaced acknowledgement", () => {
    const logged = exchange({
      ackSource: "fallback",
      ackReason: "parroting",
      speechChecks: [
        { kind: "ack", outcome: "reject", reason: "parroting", draft: "Bạn khoá dòng." },
        { kind: "probe", outcome: "pass" },
      ],
    });
    expect(notableSpeechChecks(logged)).toHaveLength(1);
    expect(exchangeReasons(logged, t)).toEqual(["Trả lời · đủ ý"]);
    expect(exchangeHasWarning(exchange({ speechChecks: [{ kind: "ack", outcome: "error", reason: "TimeoutError" }] }))).toBe(true);
  });
});

describe("LLM monitoring", () => {
  it("names the engine rule and the flags, and links a turn to Langfuse", () => {
    expect(decisionRuleLabel("insufficient_answer", t)).toBe("chưa đủ ý → hỏi thêm");
    expect(decisionRuleLabel("end_hard_timeout", t)).toBe("kết thúc buổi (hard_timeout)");
    expect(decisionRuleLabel(null, t)).toBeNull();
    expect(flagLabel("probe_off_target", t)).toBe("Hỏi thêm không trúng chỗ thiếu");
    expect(flagLabel("new_flag", t)).toBe("new_flag");
    expect(langfuseTraceUrl("http://lf/project/p1", "abc")).toBe("http://lf/project/p1/traces/abc");
    expect(langfuseTraceUrl(null, "abc")).toBeNull();
  });
});

describe("formatUsd", () => {
  it("keeps enough digits for small LLM costs", () => {
    expect(formatUsd(null)).toBe("—");
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(0.0085306)).toBe("$0.0085");
    expect(formatUsd(0.128216)).toBe("$0.128");
    expect(formatUsd(12.4)).toBe("$12.40");
  });
});
