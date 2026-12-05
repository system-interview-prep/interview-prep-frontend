'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { computeCalibration } from './featureExtractor';
import { isUsableFace, StableFaceTracker } from './presence';
import type { VisionCalibration } from './types';
import { VisionEngine } from './visionEngine';

export type PreflightPhase = 'idle' | 'requesting' | 'loading' | 'searching' | 'ready' | 'error';
export type PreflightError = 'permission' | 'no_camera' | 'busy' | 'unknown';

/** What the room needs from a passed preflight. */
export type VisionSetup = {
  calibration: VisionCalibration | null;
  /** The camera works but the face model could not run on this device. */
  inferenceUnavailable: boolean;
};

function cameraError(error: unknown): PreflightError {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'permission';
    if (error.name === 'NotFoundError' || error.name === 'OverconstrainedError') return 'no_camera';
    if (error.name === 'NotReadableError') return 'busy';
  }
  return 'unknown';
}

/**
 * Camera preflight before a video interview with camera feedback (plan §2.1,
 * §3.1): camera permission, then a usable face held for 3 s while the
 * candidate looks at the camera with a neutral face, which becomes their
 * gaze and smile reference. If the face model cannot load, the camera still
 * counts as present and the interview may start; camera feedback then reports
 * insufficient data instead of a score.
 */
export function useVisionPreflight() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const engineRef = useRef<VisionEngine | null>(null);
  const trackerRef = useRef(new StableFaceTracker());
  const calibrationRef = useRef<VisionCalibration | null>(null);
  const [phase, setPhase] = useState<PreflightPhase>('idle');
  const [error, setError] = useState<PreflightError | null>(null);
  const [progress, setProgress] = useState(0);
  const [faceVisible, setFaceVisible] = useState(false);
  const [inferenceUnavailable, setInferenceUnavailable] = useState(false);

  const release = useCallback(() => {
    engineRef.current?.stop();
    engineRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    release();
    setError(null);
    setProgress(0);
    setInferenceUnavailable(false);
    calibrationRef.current = null;
    trackerRef.current = new StableFaceTracker();
    setPhase('requesting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
    } catch (mediaError) {
      setError(cameraError(mediaError));
      setPhase('error');
      return;
    }
    streamRef.current = stream;
    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      await video.play().catch(() => undefined);
    }
    setPhase('loading');
    const engine = new VisionEngine({
      currentState: () => 'opening',
      onFrame: ({ measure }) => {
        const now = performance.now();
        setFaceVisible(isUsableFace(measure));
        const value = trackerRef.current.update(measure, now);
        if (calibrationRef.current) return;
        setProgress(value);
        if (value >= 1) {
          calibrationRef.current = computeCalibration(trackerRef.current.samples);
          setPhase('ready');
        }
      },
    });
    engineRef.current = engine;
    engine.attach(video);
    try {
      await engine.start();
      setPhase((current) => (current === 'loading' ? 'searching' : current));
    } catch {
      engineRef.current = null;
      setInferenceUnavailable(true);
      setPhase('ready');
    }
  }, [release]);

  /** The candidate confirmed their position; hands the camera over to the room. */
  const confirm = useCallback((): VisionSetup => {
    const setup = { calibration: calibrationRef.current, inferenceUnavailable };
    release();
    return setup;
  }, [inferenceUnavailable, release]);

  useEffect(() => release, [release]);

  return { videoRef, phase, error, progress, faceVisible, inferenceUnavailable, start, confirm };
}
