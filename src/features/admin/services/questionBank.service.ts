import api from "@/lib/apiClient";

export type QuestionStatus = "DRAFT" | "IN_REVIEW" | "NEEDS_REVISION" | "APPROVED" | "CALIBRATED" | "RETIRED" | "REJECTED";

// Vocabularies the interview selector matches on. Any other value is rejected by Core.
export const DIFFICULTY_BANDS = ["foundational", "intermediate", "advanced"] as const;
export const QUESTION_TYPES = ["technical", "conceptual", "system_design", "coding"] as const;
// Taxonomy version that holds skill and specialization concepts.
export const DEFAULT_TAXONOMY_VERSION = "internal-career-2026.1";
/** How far a version has been checked (Core question_bank/trust.py). */
export type QuestionTrust = "generated" | "initial" | "reviewed" | "calibrated";
/** Where a version came from (Core question_bank/trust.PROVENANCES). */
export type QuestionProvenance = "EXPERT_AUTHORED" | "EXPERT_IMPORT" | "AI_GENERATED" | "SEED" | "LEGACY";
/** How a version entered the active bank (Core question_approvals.approval_kind). */
export type AttestationKind = "EXPERT_PUBLISH" | "EXPERT_IMPORT" | "AI_APPROVAL" | "PEER_APPROVAL" | "SEED" | "LEGACY";
export type Attestation = { kind: AttestationKind; byId: string; by: string | null; at: string | null; policyVersion: string };

/**
 * Whether these roles may change Question Bank content (mirrors Core
 * `require_expert`): the interview expert only; an ADMIN account reads, even
 * when it also holds QUESTION_AUTHOR.
 */
export function canEditBankContent(roles: readonly string[] | null | undefined): boolean {
  const held = new Set((roles ?? []).map((role) => role.toUpperCase()));
  return held.has("QUESTION_AUTHOR") && !held.has("ADMIN");
}
/** What one difficulty band means, the same for every skill (Core question_bank/difficulty.py). */
export type DifficultyLevel = { band: string; label: string; audience: string; expects: string; shape: string };

/** A taxonomy concept: the id is what the selector matches on, the label is what a person reads. */
export type ConceptRef = { conceptId: string; label?: string; relevance: number };

export type QuestionBankItem = {
  questionId: string;
  stableKey: string;
  currentVersion: {
    questionVersionId: string;
    version: string;
    status: QuestionStatus;
    canonicalText: string;
    /** Approved Vietnamese wording of a question written in another language; what candidates hear. */
    localizedText?: string | null;
    canonicalLocale: string;
    questionType: string;
    difficultyBand: string;
    softAnswerSeconds: number;
    /** Drafted by the system for a skill the bank lacked (question_generation). */
    generated?: boolean;
    trust?: QuestionTrust;
    provenance?: QuestionProvenance;
  };
  /** Set when the question is retired (or emergency-disabled by an admin). */
  retiredAt?: string | null;
  /** Turns that asked this question, any version. */
  askedCount?: number;
  taxonomy: {
    roles: ConceptRef[];
    skills: ConceptRef[];
    primaryCompetency: ConceptRef | null;
  };
  updatedAt: string;
};

export type RubricCriterionInput = {
  stableKey: string; name: string; description: string; weight: number; critical?: boolean;
  anchors: Array<{ level: 0 | 1 | 2 | 3; description: string }>;
};
export type AttachRubricPayload = { rubricVersionId: string } | { minimumCoverage?: number; criteria: RubricCriterionInput[] };

export type QuestionDetail = QuestionBankItem & {
  createdAt?: string | null;
  updatedAt?: string | null;
  currentVersion: QuestionBankItem["currentVersion"] & {
    objective: string; createdBy: string; thinkingSeconds: number; hardAnswerSeconds: number;
    createdByName?: string | null;
    /** Where the question was written from: links, or a citation when there is no link. */
    sourceRefs?: string[];
  };
  approvedVersionId: string | null;
  /** How the current version entered the active bank; null while not approved or for legacy rows. */
  attestation?: Attestation | null;
  /** Review history of the current version, oldest first. */
  reviews?: QuestionReviewEntry[];
  /** What the signed-in person may do, and why not (question_bank/permissions.py). */
  actions?: Record<QuestionAction, ActionPermission>;
  reviewTypes?: string[];
  /** Items a person confirms before approving or verifying (Core: trust.REVIEW_CHECKLIST). */
  reviewChecklist?: string[];
  rubric: {
    rubricVersionId: string; stableKey: string; version: string; minimumCoverage: number; approved: boolean;
    criteria: Array<{
      stableKey: string; name: string; description: string; weight: number; critical: boolean;
      anchors?: Array<{ level: 0 | 1 | 2 | 3; description: string }>;
    }>;
  } | null;
};

export type UpdateDraftPayload = Partial<{
  canonicalText: string; objective: string; questionType: string; difficultyBand: string;
  thinkingSeconds: number; softAnswerSeconds: number; hardAnswerSeconds: number; changeSummary: string;
  sourceRefs: string[];
}>;

export type ReviewDecision = "APPROVE" | "REQUEST_CHANGES" | "REJECT";
export type QuestionAction = "edit" | "submit" | "publish" | "review" | "approve" | "revise" | "verify" | "retire";
export type ActionPermission = { allowed: boolean; reason: string | null };
export type QuestionReviewEntry = {
  id: string; reviewerId: string; reviewer: string | null; reviewType: string;
  decision: string; comment: string | null; reviewedAt: string | null;
  /** Checklist items the reviewer left unticked. */
  unconfirmed?: string[];
};
export type WorkBucket = "drafts" | "changes" | "review" | "approve";
export type WorkSummary = {
  buckets: Partial<Record<WorkBucket, number>>; generatedInReview: number; approved?: number;
  /** Approved questions nobody reviewed. */ unverified?: number; retired?: number; roles: string[];
  /** Whether this account may change content (expert) or only read (admin). */
  canEditContent?: boolean;
};
type VersionResponse = { questionVersionId: string; questionId: string; version: string; status: QuestionStatus };

export type QuestionListResponse = { items: QuestionBankItem[]; page: number; pageSize: number; total: number };
export type QuestionListParams = {
  q?: string; status?: string; difficultyBand?: string; primaryCompetency?: string; questionType?: typeof QUESTION_TYPES[number]; page?: number; pageSize?: number;
  /** "My work" bucket of the signed-in person. */
  mine?: WorkBucket;
  /** ai: drafts the system generated. */
  source?: "ai" | "human";
  trust?: QuestionTrust;
  provenance?: QuestionProvenance;
  /** true: list retired questions instead of active ones. */
  retired?: boolean;
  /** asked: the questions candidates met most first. */
  sort?: "recent" | "asked";
};

export type CreateQuestionDraftPayload = {
  stableKey: string; version: string; taxonomyVersion: string; questionType: string; difficultyBand: string;
  canonicalLocale: string; canonicalText: string; objective: string; thinkingSeconds: number;
  softAnswerSeconds: number; hardAnswerSeconds: number; contextPolicy: Record<string, unknown>;
  personalizationPolicy: Record<string, unknown>; changeSummary: string;
  taxonomyMappings: Array<{ conceptId: string; purpose: "TARGET_ROLE" | "TARGET_SKILL" | "PRIMARY_COMPETENCY" | "SUPPORTING_COMPETENCY"; relevance: number }>;
};

export type ImportSummary = { importId: string; status: string; totalRows: number; validRows: number; warningRows: number; errorRows: number };
/** One line of the staged-row list: no payload, the editor page reads the full row. */
export type ImportRowListItem = { rowId: string; rowNumber: number; status: string; stableKey: string; canonicalText: string; errors: Array<{ field: string; code: string }>; warnings: Array<{ field: string; code: string; detail?: string }>; questionId?: string | null };
export type ImportRowsPage = { items: ImportRowListItem[]; page: number; pageSize: number; total: number; counts: Record<string, number> };
export type ImportRow = { rowId: string; rowNumber: number; status: string; payload: Record<string, unknown>; errors: Array<{ field: string; code: string }>; warnings: Array<{ field: string; code: string; detail?: string }>; questionId?: string | null };
/** Fields Core lets the expert change on a staged row (import_service.EDITABLE_FIELDS). */
export type ImportRowPatch = {
  canonical_text?: string; objective?: string; question_type?: string; difficulty_band?: string;
  primary_competency_id?: string; skill_ids?: string[]; supporting_competency_ids?: string[]; target_role_ids?: string[];
  expected_points?: Array<{ stable_key: string; description: string; importance: "CORE" | "BONUS" }>;
  thinking_seconds?: number; soft_answer_seconds?: number; hard_answer_seconds?: number;
};
export type ImportCommitRow = { rowId: string; rowNumber: number; questionId: string; questionVersionId: string; status: string; warnings: Array<{ field: string; code: string; detail?: string }> };
export type ImportCommitResponse = { importId: string; status: string; created: ImportCommitRow[]; activated: number; drafts: number; errors: number };

/** Live state of the question-bank embedding pipeline (Core question_bank/embeddings.py). */
export type EmbeddingStatus = {
  enabled: boolean; model: string; dimension: number;
  activeVersions: number; embedded: number; stale: number; missing: number;
  lastEmbeddedAt: string | null; byModel: Array<{ model: string; count: number }>;
  plannerUsesEmbeddings: boolean;
};

export const questionBankApi = {
  embeddingStatus: () => api.get<EmbeddingStatus>("/admin/question-bank/embeddings/status"),
  reindexEmbeddings: (force = false) => api.post<{ queued: boolean; force: boolean }>("/admin/question-bank/embeddings/reindex", { force }),
  list: (params: QuestionListParams = {}) =>
    api.get<QuestionListResponse>("/admin/question-bank/questions", { params }),
  /** Expert: soft-remove questions from the active bank. */
  retire: (questionIds: string[], reason?: string) =>
    api.post<{ retiredQuestionIds: string[]; retiredCount: number }>("/admin/question-bank/questions/retire", { questionIds, reason }),
  /** Expert: put retired (or emergency-disabled) questions back. */
  restore: (questionIds: string[], reason?: string) =>
    api.post<{ restoredQuestionIds: string[]; restoredCount: number }>("/admin/question-bank/questions/restore", { questionIds, reason }),
  /** Admin safety switch: reason required and audited; the expert decides what happens next. */
  emergencyDisable: (questionIds: string[], reason: string) =>
    api.post<{ disabledQuestionIds: string[]; disabledCount: number }>("/admin/question-bank/questions/emergency-disable", { questionIds, reason }),
  get: (questionId: string) =>
    api.get<QuestionDetail>(`/admin/question-bank/questions/${encodeURIComponent(questionId)}`),
  attachRubric: (questionVersionId: string, payload: AttachRubricPayload) =>
    api.put<{ questionVersionId: string; rubricVersionId: string }>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/rubric`, payload),
  revise: (questionVersionId: string) =>
    api.post<VersionResponse>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/revise`),
  updateDraft: (questionVersionId: string, payload: UpdateDraftPayload) =>
    api.patch<VersionResponse>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}`, payload),
  submit: (questionVersionId: string) =>
    api.post<VersionResponse>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/submit`),
  review: (questionVersionId: string, decision: ReviewDecision, comment?: string, reviewType = "CONTENT", checklist: Record<string, boolean> = {}) =>
    api.post<{ reviewId: string; decision: ReviewDecision }>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/reviews`, { reviewType, decision, comment, checklist }),
  workSummary: () => api.get<WorkSummary>("/admin/question-bank/questions/work-summary"),
  /** Expert: publish their own draft straight into the active bank. */
  publish: (questionVersionId: string, approvalPolicyVersion = "qb-expert-publish-v1") =>
    api.post<VersionResponse>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/publish`, { approvalPolicyVersion }),
  /** Expert: approve an AI proposal or a peer's submission; every checklist item must be ticked. */
  approve: (questionVersionId: string, checklist: Record<string, boolean> = {}, comment?: string, approvalPolicyVersion = "qb-approval-v1") =>
    api.post<VersionResponse>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/approve`, { approvalPolicyVersion, checklist, comment }),
  /** A person vouches for an approved version nobody reviewed (the seeded bank). */
  verify: (questionVersionId: string, comment?: string, checklist: Record<string, boolean> = {}) =>
    api.post<{ reviewId: string; trust: QuestionTrust }>(`/admin/question-bank/question-versions/${encodeURIComponent(questionVersionId)}/verify`, { comment, checklist }),
  difficultyGuide: (locale = "vi-VN") =>
    api.get<{ version: string; levels: DifficultyLevel[]; calibrationMinSample: number }>("/admin/question-bank/difficulty-guide", { params: { locale } }),
  createDraft: (payload: CreateQuestionDraftPayload) =>
    api.post<{ questionId: string; questionVersionId: string; version: string; status: string }>("/admin/question-bank/questions/drafts", payload),
  downloadImportTemplate: (format: "csv" | "xlsx") => api.get(`/admin/question-bank/imports/template?format=${format}`, { responseType: "blob" }),
  uploadImport: (file: File) => { const body = new FormData(); body.append("file", file); return api.post<ImportSummary>("/admin/question-bank/imports", body); },
  getImport: (importId: string) => api.get<ImportSummary>(`/admin/question-bank/imports/${encodeURIComponent(importId)}`),
  getImportRow: (importId: string, rowId: string) => api.get<ImportRow>(`/admin/question-bank/imports/${encodeURIComponent(importId)}/rows/${encodeURIComponent(rowId)}`),
  getImportRows: (importId: string, params: { page: number; pageSize: number; status?: "VALID" | "ERROR" | "COMMITTED" }) =>
    api.get<ImportRowsPage>(`/admin/question-bank/imports/${encodeURIComponent(importId)}/rows`, { params }),
  patchImportRow: (importId: string, rowId: string, payload: ImportRowPatch) => api.patch<ImportRow>(`/admin/question-bank/imports/${encodeURIComponent(importId)}/rows/${encodeURIComponent(rowId)}`, payload),
  deleteImportRow: (importId: string, rowId: string) => api.delete<{ rowId: string; deleted: boolean; totalRows: number }>(`/admin/question-bank/imports/${encodeURIComponent(importId)}/rows/${encodeURIComponent(rowId)}`),
  downloadImportReport: (importId: string) => api.get(`/admin/question-bank/imports/${encodeURIComponent(importId)}/report`, { responseType: "blob" }),
  commitImport: (importId: string, idempotencyKey: string) => api.post<ImportCommitResponse>(`/admin/question-bank/imports/${encodeURIComponent(importId)}/commit`, undefined, { headers: { "Idempotency-Key": idempotencyKey } }),
};
