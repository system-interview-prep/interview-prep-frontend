import api from "@/lib/apiClient";

export type AgentSessionGroup = "all" | "attention" | "interviewing" | "preparing" | "grading" | "finished";
export type AgentLiveSession = {
  id: string;
  jobTitle: string | null;
  mode: string | null;
  status: string | null;
  startedAt: string | null;
  elapsedMs: number | null;
  budgetMinutes: number | null;
  turns: { total: number; answered: number; current: number | null; warmup: number };
  step: { step: string; state?: string; since?: string | null; endReason?: string };
  warnings: number;
  errors: number;
  ackFallbacks: number;
  lastEventAt: string | null;
  group: string;
  attention: boolean;
};

export type AgentLiveBoard = {
  sessions: AgentLiveSession[];
  total: number;
  counts: Record<AgentSessionGroup, number>;
  generatedAt: string;
};

export type AgentPipeline = {
  session: {
    id: string;
    status?: string;
    mode?: string;
    startedAt?: string | null;
    endedAt?: string | null;
    durationMinutes?: number | null;
    locale?: string | null;
  };
  live: boolean;
  liveState?: { state?: string; since?: string | null; source?: string; kind?: string } | null;
  timing?: { elapsedMs?: number | null; remainingMs?: number | null; budgetMinutes?: number | null };
  currentTurnIndex?: number | null;
  turnCounts: { total: number; warmup: number; main: number; gradable: number };
  voice?: Record<string, number | string | null> | null;
  stages: Array<{ key: string; status: string; startedAt?: string | null; endedAt?: string | null; durationMs?: number | null }>;
  questions: { turnsCount?: number; sources?: Record<string, number>; fallbackCount?: number | null; generatedQuestionCount?: number | null };
  turns: Array<{
    turnId: string;
    turnIndex: number;
    status: string;
    stage?: string;
    source?: string;
    difficulty?: string;
    target?: string;
    questionText?: string;
    spokenRejected?: boolean;
    answerSeconds?: number | null;
    askedAt?: string | null;
    answerCount: number;
    grade?: { score?: number | null; outcome?: string | null; rubricPoints?: unknown[] } | null;
  }>;
  warnings: Array<{ id?: number; at?: string | null; stage?: string; event?: string; status?: string; turnIndex?: number | null; durationMs?: number | null }>;
  evaluation?: { job?: { status?: string; attemptCount?: number; updatedAt?: string | null } | null; progress?: { graded?: number; total?: number } | null };
  ai?: { total?: number; errors?: number; totalMs?: number; p50Ms?: number | null; p95Ms?: number | null; inputTokens?: number; outputTokens?: number };
  events?: Array<{ id?: number; at?: string | null; stage?: string; event?: string; status?: string; turnIndex?: number | null; durationMs?: number | null }>;
  generatedAt: string;
};

export const agentMonitorApi = {
  async live(group: AgentSessionGroup = "all"): Promise<AgentLiveBoard> {
    const response = await api.get<{ success: boolean } & AgentLiveBoard>("/admin/expert/agent-monitor/sessions/live", { params: { group, limit: 50 } });
    return response.data;
  },
  async session(sessionId: string): Promise<AgentPipeline> {
    const response = await api.get<{ success: boolean } & AgentPipeline>(`/admin/expert/agent-monitor/sessions/${encodeURIComponent(sessionId)}`);
    return response.data;
  },
};
