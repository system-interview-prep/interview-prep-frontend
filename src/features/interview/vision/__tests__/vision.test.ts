import { describe, expect, it, vi } from 'vitest';
import {
  computeCalibration,
  detectionQuality,
  gazeCameraScore,
  headAnglesFromMatrix,
  irisOffset,
  measureFace,
  smileScores,
  type LandmarkPoint,
} from '../featureExtractor';
import { PresenceTracker, StableFaceTracker } from '../presence';
import { deriveInterviewState, frameWidth, nextDegradeLevel, sampleIntervalMs } from '../samplePolicy';
import type { FrameMeasure, VisionClientStatus, VisionWireFrame } from '../types';
import { VisionChannel } from '../visionChannel.service';
import { readVisionAssessment } from '../assessment';

function face(overrides: Partial<FrameMeasure> = {}): FrameMeasure {
  return {
    faceVisible: true,
    quality: 0.9,
    yaw: 0,
    pitch: 0,
    irisX: 0,
    irisY: 0,
    smileLeft: 0.05,
    smileRight: 0.05,
    ...overrides,
  };
}

/** 478 points on a face 30% of the frame wide, irises centred. */
function landmarks(irisShift = 0): LandmarkPoint[] {
  const points: LandmarkPoint[] = Array.from({ length: 478 }, (_, i) => ({ x: 0.35 + (i % 30) / 100, y: 0.5 }));
  const set = (index: number, x: number, y: number) => {
    points[index] = { x, y };
  };
  set(33, 0.4, 0.45);
  set(133, 0.46, 0.45);
  set(159, 0.43, 0.43);
  set(145, 0.43, 0.47);
  set(468, 0.43 + irisShift, 0.45);
  set(362, 0.54, 0.45);
  set(263, 0.6, 0.45);
  set(386, 0.57, 0.43);
  set(374, 0.57, 0.47);
  set(473, 0.57 + irisShift, 0.45);
  return points;
}

function rotationY(degrees: number): number[] {
  const r = (degrees * Math.PI) / 180;
  // Column-major 4x4 rotation about Y.
  return [Math.cos(r), 0, -Math.sin(r), 0, 0, 1, 0, 0, Math.sin(r), 0, Math.cos(r), 0, 0, 0, 0, 1];
}

describe('feature extraction', () => {
  it('reads head yaw from the transformation matrix', () => {
    expect(headAnglesFromMatrix(rotationY(20))?.yaw).toBeCloseTo(20, 1);
    expect(headAnglesFromMatrix(rotationY(0))).toEqual({ yaw: 0, pitch: 0 });
    expect(headAnglesFromMatrix([1, 2, 3])).toBeNull();
  });

  it('centres the iris offset on 0 and follows the iris', () => {
    expect(irisOffset(landmarks())).toEqual({ x: 0, y: 0 });
    expect(irisOffset(landmarks(0.015))?.x).toBeCloseTo(0.25, 2);
    expect(irisOffset(landmarks().slice(0, 468))).toBeNull();
  });

  it('scores face size and framing, not model confidence', () => {
    expect(detectionQuality(landmarks())).toBe(1);
    const small = landmarks().map((p) => ({ x: 0.5 + (p.x - 0.5) / 4, y: p.y }));
    expect(detectionQuality(small)).toBeLessThan(0.5);
    expect(detectionQuality([])).toBe(0);
  });

  it('reads only the two smile blendshapes', () => {
    expect(
      smileScores([
        { categoryName: 'mouthSmileLeft', score: 0.61234 },
        { categoryName: 'mouthSmileRight', score: 0.5 },
        { categoryName: 'eyeBlinkLeft', score: 0.9 },
      ]),
    ).toEqual({ left: 0.6123, right: 0.5 });
    expect(smileScores([{ categoryName: 'mouthSmileLeft', score: 0.6 }])).toBeNull();
  });

  it('reports no face as nulls, never as zeros', () => {
    expect(measureFace(undefined, undefined, undefined)).toEqual({
      faceVisible: false, quality: 0, yaw: null, pitch: null, irisX: null, irisY: null, smileLeft: null, smileRight: null,
    });
  });

  it('gaze score is 1 at the reference and 0.5 at the tolerance edge', () => {
    expect(gazeCameraScore(face())).toBe(1);
    expect(gazeCameraScore(face({ yaw: 15 }))).toBe(0.5);
    expect(gazeCameraScore(face({ yaw: 40 }))).toBeLessThan(0.05);
    expect(gazeCameraScore(face({ irisX: 0.12 }))).toBe(0.5);
    expect(gazeCameraScore(face({ faceVisible: false }))).toBeNull();
  });

  it('gaze is measured against the calibrated reference', () => {
    const calibration = { yaw: 10, pitch: -5, irisX: 0.05, irisY: 0, smileBaseline: 0.1, smileSpread: 0.01 };
    expect(gazeCameraScore(face({ yaw: 10, pitch: -5, irisX: 0.05 }), calibration)).toBe(1);
    expect(gazeCameraScore(face(), calibration)).toBeLessThan(1);
  });

  it('calibration averages the steady frames', () => {
    const samples = [0.1, 0.12, 0.08, 0.1, 0.1].map((smile, i) => face({ yaw: i, smileLeft: smile, smileRight: smile }));
    const calibration = computeCalibration(samples);
    expect(calibration?.yaw).toBe(2);
    expect(calibration?.smileBaseline).toBe(0.1);
    expect(calibration?.smileSpread).toBeGreaterThan(0);
    expect(computeCalibration(samples.slice(0, 3))).toBeNull();
  });
});

describe('sampling policy', () => {
  it('samples 3 fps while answering and 1 fps while the interviewer speaks', () => {
    expect(sampleIntervalMs('candidate_speaking')).toBe(333);
    expect(sampleIntervalMs('opening')).toBe(333);
    expect(sampleIntervalMs('assistant_speaking')).toBe(1000);
  });

  it('a weak device first gets a smaller frame, then a slower rate', () => {
    expect(frameWidth(0)).toBe(480);
    expect(frameWidth(1)).toBe(320);
    expect(sampleIntervalMs('candidate_speaking', 1)).toBe(333);
    expect(sampleIntervalMs('candidate_speaking', 2)).toBeGreaterThan(333);
    expect(nextDegradeLevel(0, 40, 333)).toBe(0);
    expect(nextDegradeLevel(0, 210, 333)).toBe(1);
    expect(nextDegradeLevel(2, 999, 333)).toBe(2);
  });

  it('maps room signals to rubric windows', () => {
    const base = { closing: false, opening: false, userSpeaking: false, agentSpeaking: false, turnState: null } as const;
    expect(deriveInterviewState({ ...base, closing: true, userSpeaking: true })).toBe('closing');
    expect(deriveInterviewState({ ...base, opening: true, agentSpeaking: true })).toBe('opening');
    expect(deriveInterviewState({ ...base, turnState: 'answering' })).toBe('candidate_speaking');
    // Echo of the interviewer's voice is not the candidate answering.
    expect(deriveInterviewState({ ...base, userSpeaking: true, agentSpeaking: true })).toBe('assistant_speaking');
    expect(deriveInterviewState({ ...base, userSpeaking: true })).toBe('candidate_speaking');
    expect(deriveInterviewState({ ...base, turnState: 'answering', agentSpeaking: true })).toBe('candidate_speaking');
    expect(deriveInterviewState({ ...base, agentSpeaking: true })).toBe('assistant_speaking');
    expect(deriveInterviewState(base)).toBe('idle');
  });
});

describe('presence', () => {
  it('preflight needs a usable face held for 3 s; a lost face restarts it', () => {
    const tracker = new StableFaceTracker();
    expect(tracker.update(face(), 0)).toBe(0);
    expect(tracker.update(face(), 1500)).toBe(0.5);
    expect(tracker.update(face({ quality: 0.2 }), 2000)).toBe(0);
    tracker.update(face(), 2100);
    expect(tracker.update(face(), 5100)).toBe(1);
    expect(tracker.samples).toHaveLength(2);
  });

  it('warns after 5 s, pauses after 15 s, and resumes only on confirmation', () => {
    const tracker = new PresenceTracker();
    expect(tracker.update(false, 0)).toBe('ok');
    expect(tracker.update(false, 5000)).toBe('warn');
    expect(tracker.update(true, 6000)).toBe('ok');
    tracker.update(false, 10_000);
    expect(tracker.update(false, 25_000)).toBe('paused');
    expect(tracker.update(true, 26_000)).toBe('paused');
    expect(tracker.pausedMs(30_000)).toBe(5000);
    expect(tracker.resume(30_000)).toBe('ok');
    expect(tracker.pausedMs(40_000)).toBe(5000);
  });
});

const status: VisionClientStatus = {
  camera_enabled: true,
  inference_backend: 'gpu',
  inference_error: null,
  dropped_frames: 0,
  scoring_paused_ms: 0,
};

function wire(timestamp: number): VisionWireFrame {
  return {
    timestamp_ms: timestamp,
    face_visible: true,
    detection_quality: 0.9,
    head_yaw: 0,
    head_pitch: 0,
    gaze_camera_score: 1,
    smile_left: 0.1,
    smile_right: 0.1,
    interview_state: 'candidate_speaking',
    turn_id: 'q1',
  };
}

function decode(payload: Uint8Array) {
  return JSON.parse(new TextDecoder().decode(payload));
}

describe('vision channel', () => {
  it('batches frames by count and sends the schema the agent expects', async () => {
    const sent: Uint8Array[] = [];
    const channel = new VisionChannel(async (payload) => { sent.push(payload); }, 3, 10_000);
    channel.push(wire(1), status);
    channel.push(wire(2), status);
    expect(sent).toHaveLength(0);
    channel.push(wire(3), status);
    await Promise.resolve();
    expect(sent).toHaveLength(1);
    const message = decode(sent[0]);
    expect(message).toMatchObject({ type: 'vision.features', schema_version: 1, status });
    expect(message.frames.map((f: VisionWireFrame) => f.timestamp_ms)).toEqual([1, 2, 3]);
    // No image, landmark or embedding field ever leaves the browser.
    expect(Object.keys(message.frames[0]).sort()).toEqual(Object.keys(wire(0)).sort());
  });

  it('flushes on a timer and on close, then refuses frames', async () => {
    vi.useFakeTimers();
    const sent: Uint8Array[] = [];
    const channel = new VisionChannel(async (payload) => { sent.push(payload); }, 20, 2000);
    channel.push(wire(1), status);
    await vi.advanceTimersByTimeAsync(2000);
    expect(sent).toHaveLength(1);
    channel.push(wire(2), status);
    await channel.close();
    expect(sent).toHaveLength(2);
    channel.push(wire(3), status);
    await channel.flush();
    expect(sent).toHaveLength(2);
    vi.useRealTimers();
  });

  it('sends calibration and status-only messages; a failed publish never throws', async () => {
    const sent: Uint8Array[] = [];
    const channel = new VisionChannel(async (payload) => { sent.push(payload); });
    await channel.sendCalibration({ yaw: 0, pitch: 0, irisX: 0, irisY: 0, smileBaseline: 0.1, smileSpread: 0.02 });
    await channel.sendStatus({ ...status, inference_error: 'init_failed' });
    expect(decode(sent[0])).toEqual({ type: 'vision.calibration', schema_version: 1, smile_baseline: 0.1, smile_spread: 0.02 });
    expect(decode(sent[1])).toMatchObject({ frames: [], status: { inference_error: 'init_failed' } });

    const failing = new VisionChannel(async () => { throw new Error('room closed'); }, 1);
    failing.push(wire(1), status);
    await Promise.resolve();
    await failing.flush();
    expect(failing.failedBatches).toBe(1);
  });
});

describe('report summary', () => {
  it('accepts a scored or insufficient summary and rejects anything else', () => {
    expect(readVisionAssessment({ status: 'scored', score: 72.5 })?.score).toBe(72.5);
    expect(readVisionAssessment({ status: 'insufficient_data', score: null, reason: 'low_quality' })?.reason).toBe('low_quality');
    expect(readVisionAssessment({ status: 'scored', score: null })).toBeNull();
    expect(readVisionAssessment({ status: 'confident' })).toBeNull();
    expect(readVisionAssessment(undefined)).toBeNull();
  });
});
