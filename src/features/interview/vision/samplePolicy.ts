import type { InterviewVisionState } from './types';

/**
 * Sampling by interview state (plan §3): 3 fps while the candidate answers and
 * during the opening/closing smile windows, 1 fps while the interviewer
 * speaks or nothing happens. A weak device first gets a smaller frame, then a
 * slower rate.
 */
const BASE_INTERVAL_MS: Record<InterviewVisionState, number> = {
  candidate_speaking: 333,
  opening: 333,
  closing: 333,
  assistant_speaking: 1000,
  idle: 1000,
};

/** Level 0 is normal; 1 shrinks the frame; 2 also slows sampling. */
export const MAX_DEGRADE_LEVEL = 2;
const FRAME_WIDTH = [480, 320, 320] as const;
const RATE_FACTOR = [1, 1, 1.75] as const;

export function sampleIntervalMs(state: InterviewVisionState, degradeLevel = 0): number {
  const level = Math.min(MAX_DEGRADE_LEVEL, Math.max(0, degradeLevel));
  return Math.round(BASE_INTERVAL_MS[state] * RATE_FACTOR[level]);
}

export function frameWidth(degradeLevel = 0): number {
  return FRAME_WIDTH[Math.min(MAX_DEGRADE_LEVEL, Math.max(0, degradeLevel))];
}

/**
 * Inference that takes most of the sampling interval (or over 150 ms) means
 * the device is struggling: step down. Never steps back up within a session,
 * so the rate does not oscillate.
 */
export function nextDegradeLevel(current: number, averageInferenceMs: number, intervalMs: number): number {
  if (current >= MAX_DEGRADE_LEVEL) return current;
  if (averageInferenceMs > 150 || averageInferenceMs > intervalMs * 0.6) return current + 1;
  return current;
}

export type InterviewSignals = {
  closing: boolean;
  /** True until the candidate's first answer starts: the greeting is the opening window. */
  opening: boolean;
  userSpeaking: boolean;
  agentSpeaking: boolean;
  /** The agent's answer window ('answering' = an answer is in progress). */
  turnState: 'answering' | 'processing' | 'listening' | null;
};

/** Which rubric window a frame captured now belongs to. */
export function deriveInterviewState(signals: InterviewSignals): InterviewVisionState {
  if (signals.closing) return 'closing';
  if (signals.opening) return 'opening';
  // The agent's answer window is authoritative. Raw active-speaker state also
  // fires on the interviewer's voice echoing into the mic, so it only counts
  // while the interviewer is silent.
  if (signals.turnState === 'answering') return 'candidate_speaking';
  if (signals.userSpeaking && !signals.agentSpeaking) return 'candidate_speaking';
  if (signals.agentSpeaking) return 'assistant_speaking';
  return 'idle';
}
