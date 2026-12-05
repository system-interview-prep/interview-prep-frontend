/// <reference lib="webworker" />
/**
 * Runs Face Landmarker off the main thread so inference never blocks the UI
 * or the LiveKit audio. Receives downscaled ImageBitmaps, returns numbers only.
 */
import type { FaceLandmarker } from '@mediapipe/tasks-vision';
import { measureFace } from './featureExtractor';
import { createFaceLandmarker } from './mediapipeRuntime';
import type { VisionWorkerRequest, VisionWorkerResponse } from './types';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let landmarker: FaceLandmarker | null = null;
let lastTimestamp = 0;

function reply(message: VisionWorkerResponse): void {
  scope.postMessage(message);
}

scope.onmessage = async (event: MessageEvent<VisionWorkerRequest>) => {
  const message = event.data;
  if (message.type === 'init') {
    try {
      const created = await createFaceLandmarker(message.wasmBase, message.modelUrl, message.preferGpu);
      landmarker = created.landmarker;
      reply({ type: 'ready', backend: created.backend });
    } catch {
      reply({ type: 'error', code: 'init_failed' });
    }
    return;
  }
  if (message.type === 'close') {
    landmarker?.close();
    landmarker = null;
    scope.close();
    return;
  }
  // 'frame'
  const { bitmap, id } = message;
  if (!landmarker) {
    bitmap.close();
    reply({ type: 'result', id, measure: null, inferenceMs: 0 });
    return;
  }
  // detectForVideo needs strictly increasing timestamps.
  lastTimestamp = Math.max(lastTimestamp + 1, Math.round(message.timestamp));
  const started = performance.now();
  try {
    const result = landmarker.detectForVideo(bitmap, lastTimestamp);
    const measure = measureFace(
      result.faceLandmarks?.[0],
      result.faceBlendshapes?.[0]?.categories,
      result.facialTransformationMatrixes?.[0]?.data,
    );
    reply({ type: 'result', id, measure, inferenceMs: performance.now() - started });
  } catch {
    reply({ type: 'result', id, measure: null, inferenceMs: performance.now() - started });
  } finally {
    bitmap.close();
  }
};
