import type { FrameMeasure, PresenceState } from './types';

/** Starting values from plan §2.1, to be tuned after the pilot. */
export const PREFLIGHT_STABLE_MS = 3000;
export const PRESENCE_WARN_MS = 5000;
export const PRESENCE_PAUSE_MS = 15000;
/** A face smaller or more cut off than this is not a usable frame. */
export const MIN_FACE_QUALITY = 0.5;

export function isUsableFace(measure: FrameMeasure | null): boolean {
  return Boolean(measure?.faceVisible && measure.quality >= MIN_FACE_QUALITY);
}

/**
 * Preflight: a usable face held for 3 s continuously. Keeps the frames of the
 * current streak, which become the gaze/neutral-face calibration.
 */
export class StableFaceTracker {
  private streakStart: number | null = null;
  private streak: FrameMeasure[] = [];

  constructor(private readonly requiredMs = PREFLIGHT_STABLE_MS) {}

  update(measure: FrameMeasure | null, now: number): number {
    if (!isUsableFace(measure)) {
      this.streakStart = null;
      this.streak = [];
      return 0;
    }
    if (this.streakStart === null) this.streakStart = now;
    this.streak.push(measure as FrameMeasure);
    if (this.streak.length > 60) this.streak.shift();
    return Math.min(1, (now - this.streakStart) / this.requiredMs);
  }

  get samples(): FrameMeasure[] {
    return [...this.streak];
  }
}

/**
 * In the room: no face for 5 s -> 'warn' (check the frame); 15 s -> 'paused'
 * (camera scoring stops until the candidate confirms). A lost face is never a
 * low score: paused time is simply not scored.
 */
export class PresenceTracker {
  private missingSince: number | null = null;
  private pausedSince: number | null = null;
  private pausedTotalMs = 0;
  private current: PresenceState = 'ok';

  update(faceVisible: boolean, now: number): PresenceState {
    if (this.current === 'paused') return this.current;
    if (faceVisible) {
      this.missingSince = null;
      this.current = 'ok';
      return this.current;
    }
    if (this.missingSince === null) this.missingSince = now;
    const missing = now - this.missingSince;
    if (missing >= PRESENCE_PAUSE_MS) {
      this.current = 'paused';
      this.pausedSince = now;
    } else if (missing >= PRESENCE_WARN_MS) {
      this.current = 'warn';
    }
    return this.current;
  }

  /** The candidate confirmed they are back in frame. */
  resume(now: number): PresenceState {
    if (this.pausedSince !== null) this.pausedTotalMs += Math.max(0, now - this.pausedSince);
    this.pausedSince = null;
    this.missingSince = null;
    this.current = 'ok';
    return this.current;
  }

  get state(): PresenceState {
    return this.current;
  }

  pausedMs(now: number): number {
    return Math.round(this.pausedTotalMs + (this.pausedSince === null ? 0 : Math.max(0, now - this.pausedSince)));
  }
}
