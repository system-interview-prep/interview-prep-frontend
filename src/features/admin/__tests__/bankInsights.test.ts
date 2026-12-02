import { describe, expect, it } from "vitest";
import { evidenceFacts } from "@features/admin/components/BankSuggestionCard";
import { percent, suggestionAbilities } from "@features/admin/services/bankInsights.service";

describe("bank suggestions", () => {
  it("lets the interview expert decide every finding and the admin none", () => {
    for (const kind of ["RUBRIC_GAP", "REVISE", "RETIRE", "VARIANT", "DUPLICATE"] as const) {
      expect(suggestionAbilities(kind, ["QUESTION_AUTHOR"])).toEqual({ accept: true, dismiss: true });
      expect(suggestionAbilities(kind, ["ADMIN"])).toEqual({ accept: false, dismiss: false });
      expect(suggestionAbilities(kind, ["ADMIN", "QUESTION_AUTHOR"])).toEqual({ accept: false, dismiss: false });
    }
    // Retired roles decide nothing.
    expect(suggestionAbilities("VARIANT", ["QUESTION_BANK_ADMIN"])).toEqual({ accept: false, dismiss: false });
    expect(suggestionAbilities("REVISE", ["QUESTION_REVIEWER"])).toEqual({ accept: false, dismiss: false });
  });

  it("states the evidence in short facts", () => {
    const t = (key: string) =>
      ({
        "bankAi.fact.asked": "Hỏi {asked} lần, chấm {graded}",
        "bankAi.fact.missed": "Thiếu {rate} trong {n} câu trả lời",
        "bankAi.fact.mean": "Điểm TB {score}/10",
      })[key] ?? key;
    expect(
      evidenceFacts({ kind: "RUBRIC_GAP", evidence: { asked: 8, graded: 6, missedRate: 0.833, criterionAnswers: 6, meanScore: 4.25 } }, t),
    ).toEqual(["Hỏi 8 lần, chấm 6", "Thiếu 83% trong 6 câu trả lời", "Điểm TB 4.3/10"]);
    expect(percent(null)).toBe("—");
  });
});
