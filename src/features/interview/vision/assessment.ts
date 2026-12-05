/** The camera feedback summary returned beside the answer report (`vision_assessment`). */
export type VisionAssessment = {
  schema_version: number;
  rubric_version: string;
  model_version?: string;
  status: 'scored' | 'insufficient_data';
  reason: 'camera_missing' | 'low_quality' | 'inference_unavailable' | null;
  score: number | null;
  gaze?: {
    status: 'scored' | 'insufficient_data';
    level: number | null;
    toward_ratio: number | null;
    valid_frames: number;
    total_frames: number;
    coverage: number | null;
  };
  smile?: {
    status: 'scored' | 'insufficient_data';
    level: number | null;
    valid_windows: number;
    clear_windows: number;
  };
  valid_frame_ratio?: number | null;
  camera_quality?: 'good' | 'poor' | 'unknown';
  presence_status?: 'present' | 'intermittent' | 'not_detected' | 'unknown';
  updated_at?: string;
};

export function readVisionAssessment(value: unknown): VisionAssessment | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<VisionAssessment>;
  if (candidate.status !== 'scored' && candidate.status !== 'insufficient_data') return null;
  if (candidate.status === 'scored' && typeof candidate.score !== 'number') return null;
  return candidate as VisionAssessment;
}
