/**
 * Camera presentation feedback (interview-prep-core:
 * src/modules/interviews/VISION_CONFIDENCE_IMPLEMENTATION_PLAN.md).
 *
 * The browser runs MediaPipe on the local camera and sends only these
 * normalized numbers; never an image, a landmark list or a face embedding.
 */

export const VISION_SCHEMA_VERSION = 1;
export const VISION_TOPIC = 'intervia.vision.features';

export type InterviewVisionState =
  | 'candidate_speaking'
  | 'assistant_speaking'
  | 'opening'
  | 'closing'
  | 'idle';

/** What the worker measures on one frame, before calibration. */
export type FrameMeasure = {
  faceVisible: boolean;
  /** 0..1: face size and how much of it is inside the frame. */
  quality: number;
  /** Degrees, from the facial transformation matrix. */
  yaw: number | null;
  pitch: number | null;
  /** Iris position inside the eye, centred on 0 (about -0.5..0.5). */
  irisX: number | null;
  irisY: number | null;
  smileLeft: number | null;
  smileRight: number | null;
};

/** The candidate's own straight-at-camera, neutral-face reference (preflight). */
export type VisionCalibration = {
  yaw: number;
  pitch: number;
  irisX: number;
  irisY: number;
  smileBaseline: number;
  smileSpread: number;
};

/** One frame on the wire (snake_case: the Python contract). */
export type VisionWireFrame = {
  timestamp_ms: number;
  face_visible: boolean;
  detection_quality: number;
  head_yaw: number | null;
  head_pitch: number | null;
  gaze_camera_score: number | null;
  smile_left: number | null;
  smile_right: number | null;
  interview_state: InterviewVisionState;
  turn_id: string | null;
};

export type VisionClientStatus = {
  camera_enabled: boolean;
  inference_backend: 'gpu' | 'cpu' | null;
  inference_error: string | null;
  dropped_frames: number;
  scoring_paused_ms: number;
};

/** 'warn' after 5 s without a face, 'paused' after 15 s (plan §2.1). */
export type PresenceState = 'ok' | 'warn' | 'paused';

export type VisionBackend = 'gpu' | 'cpu';

/** Messages to the worker. */
export type VisionWorkerRequest =
  | { type: 'init'; wasmBase: string; modelUrl: string; preferGpu: boolean }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; timestamp: number }
  | { type: 'close' };

/** Messages from the worker. */
export type VisionWorkerResponse =
  | { type: 'ready'; backend: VisionBackend }
  | { type: 'error'; code: string }
  | { type: 'result'; id: number; measure: FrameMeasure | null; inferenceMs: number };
