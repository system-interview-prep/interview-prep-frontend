/**
 * Face Landmarker setup inside the vision worker (v1: face only; Pose/Hand
 * are added only once a body/hand rubric is approved).
 */
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import type { VisionBackend } from './types';

/**
 * tasks-vision loads its WASM glue with importScripts(), which throws in a
 * module worker. A synchronous XHR plus global eval is the classic-worker
 * equivalent (sync XHR is allowed in workers): the glue declares
 * `var ModuleFactory`, which global eval puts on `self`, where tasks-vision
 * looks for it.
 */
function installImportScriptsShim(): void {
  const scope = self as unknown as { importScripts: (...urls: string[]) => void; __visionShim?: boolean };
  if (scope.__visionShim) return;
  scope.importScripts = (...urls: string[]) => {
    for (const url of urls) {
      const request = new XMLHttpRequest();
      request.open('GET', url, false);
      request.send();
      if (request.status < 200 || request.status >= 300) {
        throw new Error(`vision asset ${request.status}`);
      }
      (0, eval)(request.responseText);
    }
  };
  scope.__visionShim = true;
}

export async function createFaceLandmarker(
  wasmBase: string,
  modelUrl: string,
  preferGpu: boolean,
): Promise<{ landmarker: FaceLandmarker; backend: VisionBackend }> {
  installImportScriptsShim();
  const fileset = await FilesetResolver.forVisionTasks(wasmBase);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO' as const,
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  if (preferGpu && typeof OffscreenCanvas !== 'undefined') {
    try {
      return { landmarker: await FaceLandmarker.createFromOptions(fileset, options('GPU')), backend: 'gpu' };
    } catch {
      // No WebGL2 in workers on this browser: fall through to the CPU (WASM) path.
    }
  }
  return { landmarker: await FaceLandmarker.createFromOptions(fileset, options('CPU')), backend: 'cpu' };
}
