import type { FrameMeasure, VisionCalibration } from './types';

/** The pieces of a FaceLandmarker result this module reads. */
export type LandmarkPoint = { x: number; y: number };
export type BlendshapeCategory = { categoryName: string; score: number };

// MediaPipe Face Mesh (478 points with irises): eye corners, lids, iris centres.
// Both eyes are read in image-x order so a positive offset means the same direction.
const EYES = [
  { from: 33, to: 133, upper: 159, lower: 145, iris: 468 },
  { from: 362, to: 263, upper: 386, lower: 374, iris: 473 },
] as const;

/** A face this wide (share of the frame) or wider has full size quality. */
const FULL_QUALITY_FACE_WIDTH = 0.18;

const RAD_TO_DEG = 180 / Math.PI;

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  // `|| 0` turns -0 into 0 so it never reaches the wire as "-0".
  return Math.round(value * factor) / factor || 0;
}

/** Yaw/pitch in degrees from a 4x4 column-major facial transformation matrix. */
export function headAnglesFromMatrix(data: ArrayLike<number>): { yaw: number; pitch: number } | null {
  if (data.length < 16) return null;
  // Column-major: element (row r, column c) is data[c * 4 + r].
  const r20 = data[2];
  const r21 = data[6];
  const r22 = data[10];
  const yaw = Math.atan2(-r20, Math.hypot(r21, r22)) * RAD_TO_DEG;
  const pitch = Math.atan2(r21, r22) * RAD_TO_DEG;
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return null;
  return { yaw: round(yaw, 2), pitch: round(pitch, 2) };
}

/** Iris centre inside each eye, averaged over both eyes; 0 is the middle. */
export function irisOffset(landmarks: LandmarkPoint[]): { x: number; y: number } | null {
  if (landmarks.length < 478) return null;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const eye of EYES) {
    const a = landmarks[eye.from];
    const b = landmarks[eye.to];
    const up = landmarks[eye.upper];
    const low = landmarks[eye.lower];
    const iris = landmarks[eye.iris];
    const width = b.x - a.x;
    const height = low.y - up.y;
    if (Math.abs(width) > 1e-4) xs.push((iris.x - a.x) / width - 0.5);
    if (Math.abs(height) > 1e-4) ys.push((iris.y - up.y) / height - 0.5);
  }
  if (!xs.length || !ys.length) return null;
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  return { x: round(mean(xs)), y: round(mean(ys)) };
}

/** Face size and share of the face inside the frame, 0..1. Not a model confidence. */
export function detectionQuality(landmarks: LandmarkPoint[]): number {
  if (!landmarks.length) return 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let inside = 0;
  for (const point of landmarks) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    if (point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1) inside += 1;
  }
  const size = Math.min(1, (maxX - minX) / FULL_QUALITY_FACE_WIDTH);
  return round(Math.max(0, size * (inside / landmarks.length)), 3);
}

export function smileScores(categories: BlendshapeCategory[]): { left: number; right: number } | null {
  const left = categories.find((c) => c.categoryName === 'mouthSmileLeft')?.score;
  const right = categories.find((c) => c.categoryName === 'mouthSmileRight')?.score;
  if (left === undefined || right === undefined) return null;
  return { left: round(left), right: round(right) };
}

/** Everything the worker reports for one FaceLandmarker result (first face only). */
export function measureFace(
  landmarks: LandmarkPoint[] | undefined,
  blendshapes: BlendshapeCategory[] | undefined,
  matrix: ArrayLike<number> | undefined,
): FrameMeasure {
  if (!landmarks || landmarks.length === 0) {
    return { faceVisible: false, quality: 0, yaw: null, pitch: null, irisX: null, irisY: null, smileLeft: null, smileRight: null };
  }
  const angles = matrix ? headAnglesFromMatrix(matrix) : null;
  const iris = irisOffset(landmarks);
  const smile = blendshapes ? smileScores(blendshapes) : null;
  return {
    faceVisible: true,
    quality: detectionQuality(landmarks),
    yaw: angles?.yaw ?? null,
    pitch: angles?.pitch ?? null,
    irisX: iris?.x ?? null,
    irisY: iris?.y ?? null,
    smileLeft: smile?.left ?? null,
    smileRight: smile?.right ?? null,
  };
}

// Deviation from the calibrated reference that still reads as "near the camera".
const YAW_TOLERANCE_DEG = 15;
const PITCH_TOLERANCE_DEG = 12;
const IRIS_X_TOLERANCE = 0.12;
const IRIS_Y_TOLERANCE = 0.2;

export const NO_CALIBRATION: VisionCalibration = {
  yaw: 0,
  pitch: 0,
  irisX: 0,
  irisY: 0,
  smileBaseline: 0.05,
  smileSpread: 0,
};

/**
 * 0..1, 0.5 at the edge of the tolerance on the worst axis. Head and eyes
 * must both point roughly at the camera; looking away is not penalized
 * beyond lowering this frame's score.
 */
export function gazeCameraScore(measure: FrameMeasure, calibration: VisionCalibration = NO_CALIBRATION): number | null {
  if (!measure.faceVisible || measure.yaw === null || measure.pitch === null) return null;
  const deviations = [
    Math.abs(measure.yaw - calibration.yaw) / YAW_TOLERANCE_DEG,
    Math.abs(measure.pitch - calibration.pitch) / PITCH_TOLERANCE_DEG,
  ];
  if (measure.irisX !== null) deviations.push(Math.abs(measure.irisX - calibration.irisX) / IRIS_X_TOLERANCE);
  if (measure.irisY !== null) deviations.push(Math.abs(measure.irisY - calibration.irisY) / IRIS_Y_TOLERANCE);
  const worst = Math.max(...deviations);
  return round(1 / (1 + worst ** 4), 3);
}

/** Reference from frames where the candidate looked at the camera with a neutral face. */
export function computeCalibration(samples: FrameMeasure[]): VisionCalibration | null {
  const usable = samples.filter(
    (m) => m.faceVisible && m.yaw !== null && m.pitch !== null && m.smileLeft !== null && m.smileRight !== null,
  );
  if (usable.length < 5) return null;
  const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
  const smiles = usable.map((m) => ((m.smileLeft as number) + (m.smileRight as number)) / 2);
  const smileBaseline = mean(smiles);
  const smileSpread = Math.sqrt(mean(smiles.map((s) => (s - smileBaseline) ** 2)));
  const irisXs = usable.flatMap((m) => (m.irisX === null ? [] : [m.irisX]));
  const irisYs = usable.flatMap((m) => (m.irisY === null ? [] : [m.irisY]));
  return {
    yaw: round(mean(usable.map((m) => m.yaw as number)), 2),
    pitch: round(mean(usable.map((m) => m.pitch as number)), 2),
    irisX: irisXs.length ? round(mean(irisXs)) : 0,
    irisY: irisYs.length ? round(mean(irisYs)) : 0,
    smileBaseline: round(smileBaseline),
    smileSpread: round(smileSpread),
  };
}
