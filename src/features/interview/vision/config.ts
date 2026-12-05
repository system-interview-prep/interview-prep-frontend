/** Feature flag and asset locations for camera feedback. */

const TASKS_VISION_VERSION = '0.10.21';

/**
 * Off unless NEXT_PUBLIC_INTERVIEW_VISION_ENABLED=1. When on, a video
 * interview cannot start until the camera preflight passes; the voice worker
 * must run with INTERVIEW_VISION_ENABLED=1 to score the frames.
 */
export function isInterviewVisionEnabled(): boolean {
  return process.env.NEXT_PUBLIC_INTERVIEW_VISION_ENABLED === '1';
}

/** MediaPipe WASM; self-host by pointing this at a copy of node_modules/@mediapipe/tasks-vision/wasm. */
export function visionWasmBase(): string {
  return (
    process.env.NEXT_PUBLIC_VISION_WASM_BASE ||
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${TASKS_VISION_VERSION}/wasm`
  );
}

export function visionModelUrl(): string {
  return (
    process.env.NEXT_PUBLIC_VISION_MODEL_URL ||
    'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
  );
}
