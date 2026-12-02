'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { gazeCameraScore, NO_CALIBRATION } from './featureExtractor';
import { PresenceTracker } from './presence';
import { deriveInterviewState, type InterviewSignals } from './samplePolicy';
import type { PresenceState, VisionBackend, VisionClientStatus } from './types';
import { VisionEngine } from './visionEngine';
import { VisionChannel, type VisionSender } from './visionChannel.service';
import type { VisionSetup } from './useVisionPreflight';

/** The greeting window closes at the first answer, or after this long. */
const OPENING_MAX_MS = 60000;

type Options = {
  enabled: boolean;
  /** Connected to the room and the interview not closed. */
  active: boolean;
  setup: VisionSetup | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  cameraEnabled: boolean;
  signals: Omit<InterviewSignals, 'opening'>;
  /** Groups answering frames per question (the question's start time). */
  turnId: string | null;
  publish: VisionSender;
};

/**
 * Camera feedback inside the interview room: samples the local camera track
 * by interview state, sends normalized features to the agent, and tracks
 * presence (5 s without a face: warn; 15 s: camera scoring paused until the
 * candidate confirms). It never touches the voice path: any failure here only
 * makes camera feedback report insufficient data.
 */
export function useInterviewVision({ enabled, active, setup, videoRef, cameraEnabled, signals, turnId, publish }: Options) {
  const [presence, setPresence] = useState<PresenceState>('ok');
  const [backend, setBackend] = useState<VisionBackend | null>(null);
  const [inferenceFailed, setInferenceFailed] = useState(false);
  const channelRef = useRef<VisionChannel | null>(null);
  const engineRef = useRef<VisionEngine | null>(null);
  const presenceRef = useRef(new PresenceTracker());
  const startedAtRef = useRef(0);
  const lastTimestampRef = useRef(-1);
  const openingRef = useRef(true);
  const signalsRef = useRef(signals);
  const turnIdRef = useRef(turnId);
  const cameraRef = useRef(cameraEnabled);
  const publishRef = useRef(publish);
  const inferenceFailedRef = useRef(false);

  useEffect(() => {
    signalsRef.current = signals;
    turnIdRef.current = turnId;
    publishRef.current = publish;
    // Only the agent's answer window ends the greeting: active-speaker state
    // also fires on echo or a short "dạ", which emptied the opening window.
    if (signals.turnState === 'answering') openingRef.current = false;
  });

  const status = useCallback((): VisionClientStatus => {
    const engine = engineRef.current;
    return {
      camera_enabled: cameraRef.current,
      inference_backend: engine?.backend ?? null,
      inference_error: inferenceFailedRef.current ? 'init_failed' : null,
      dropped_frames: engine?.droppedFrames ?? 0,
      scoring_paused_ms: presenceRef.current.pausedMs(performance.now()),
    };
  }, []);

  const currentState = useCallback(() => {
    if (openingRef.current && performance.now() - startedAtRef.current > OPENING_MAX_MS) openingRef.current = false;
    return deriveInterviewState({ ...signalsRef.current, opening: openingRef.current });
  }, []);

  const updatePresence = useCallback((faceVisible: boolean) => {
    const next = presenceRef.current.update(faceVisible, performance.now());
    setPresence((previous) => (previous === next ? previous : next));
    return next;
  }, []);

  useEffect(() => {
    if (!enabled || !active || !setup) return;
    let cancelled = false;
    startedAtRef.current = performance.now();
    lastTimestampRef.current = -1;
    openingRef.current = true;
    presenceRef.current = new PresenceTracker();
    const channel = new VisionChannel((payload) => publishRef.current(payload));
    channelRef.current = channel;
    if (setup.calibration) void channel.sendCalibration(setup.calibration);
    const calibration = setup.calibration ?? NO_CALIBRATION;

    const engine = new VisionEngine({
      currentState,
      onFrame: ({ measure, capturedAt }) => {
        // An unmeasured frame (inference error) says nothing about the face.
        if (!measure) return;
        if (updatePresence(measure.faceVisible) === 'paused') return;
        const timestamp = Math.max(lastTimestampRef.current + 1, Math.round(capturedAt - startedAtRef.current));
        lastTimestampRef.current = timestamp;
        channel.push(
          {
            timestamp_ms: timestamp,
            face_visible: measure.faceVisible,
            detection_quality: measure.quality,
            head_yaw: measure.yaw,
            head_pitch: measure.pitch,
            gaze_camera_score: gazeCameraScore(measure, calibration),
            smile_left: measure.smileLeft,
            smile_right: measure.smileRight,
            interview_state: currentState(),
            turn_id: turnIdRef.current,
          },
          status(),
        );
      },
    });
    engineRef.current = engine;
    engine.attach(cameraRef.current ? videoRef.current : null);

    const markInferenceFailed = () => {
      inferenceFailedRef.current = true;
      setInferenceFailed(true);
      void channel.sendStatus(status());
    };
    inferenceFailedRef.current = false;
    if (setup.inferenceUnavailable) {
      markInferenceFailed();
    } else {
      engine
        .start()
        .then((value) => {
          if (!cancelled) setBackend(value);
        })
        .catch(() => {
          if (!cancelled) markInferenceFailed();
        });
    }

    // With the camera off no frame arrives: presence still has to move.
    const presenceTimer = window.setInterval(() => {
      if (!cameraRef.current) updatePresence(false);
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(presenceTimer);
      engine.stop();
      engineRef.current = null;
      void channel.close();
      channelRef.current = null;
      // A new connection starts with a fresh tracker: no stale warning carries over.
      setPresence('ok');
    };
  }, [active, currentState, enabled, setup, status, updatePresence, videoRef]);

  useEffect(() => {
    cameraRef.current = cameraEnabled;
    engineRef.current?.attach(cameraEnabled ? videoRef.current : null);
    const channel = channelRef.current;
    if (channel) void channel.sendStatus(status());
  }, [cameraEnabled, status, videoRef]);

  /** The candidate is back in frame: camera scoring resumes. */
  const resumeScoring = useCallback(() => {
    setPresence(presenceRef.current.resume(performance.now()));
  }, []);

  /** Sends buffered frames now; call before leaving the room. */
  const flush = useCallback(async () => {
    await channelRef.current?.flush().catch(() => undefined);
  }, []);

  return { presence, backend, inferenceFailed, resumeScoring, flush };
}
