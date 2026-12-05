import { visionModelUrl, visionWasmBase } from './config';
import { frameWidth, nextDegradeLevel, sampleIntervalMs } from './samplePolicy';
import type {
  FrameMeasure,
  InterviewVisionState,
  VisionBackend,
  VisionWorkerRequest,
  VisionWorkerResponse,
} from './types';

export type EngineFrame = {
  /** Null when the frame could not be measured (inference error). */
  measure: FrameMeasure | null;
  /** performance.now() when the frame was captured. */
  capturedAt: number;
};

type EngineOptions = {
  onFrame: (frame: EngineFrame) => void;
  /** Read at each tick: the interview state decides the sampling rate. */
  currentState: () => InterviewVisionState;
};

const INIT_TIMEOUT_MS = 20000;
const STALE_FRAME_MS = 3000;

/**
 * Main-thread side of the vision worker. One frame in flight at most: a tick
 * that finds the worker busy drops its frame (counted) instead of queueing,
 * so latency never builds up (plan §3.5). A slow device is stepped down
 * (smaller frame, then slower rate).
 */
export class VisionEngine {
  private worker: Worker | null = null;
  private video: HTMLVideoElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: { id: number; capturedAt: number } | null = null;
  private nextId = 1;
  private averageInferenceMs = 0;
  private stopped = false;
  degradeLevel = 0;
  droppedFrames = 0;
  backend: VisionBackend | null = null;

  constructor(private readonly options: EngineOptions) {}

  async start(): Promise<VisionBackend> {
    const worker = new Worker(new URL('./vision.worker.ts', import.meta.url), { type: 'module' });
    this.worker = worker;
    const backend = await new Promise<VisionBackend>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('vision_init_timeout')), INIT_TIMEOUT_MS);
      worker.onmessage = (event: MessageEvent<VisionWorkerResponse>) => {
        const message = event.data;
        if (message.type === 'ready') {
          clearTimeout(timeout);
          resolve(message.backend);
        } else if (message.type === 'error') {
          clearTimeout(timeout);
          reject(new Error(message.code));
        }
      };
      worker.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('vision_worker_failed'));
      };
      this.post({ type: 'init', wasmBase: visionWasmBase(), modelUrl: visionModelUrl(), preferGpu: true });
    }).catch((error) => {
      this.stop();
      throw error;
    });
    if (this.stopped) throw new Error('vision_stopped');
    this.backend = backend;
    worker.onmessage = (event: MessageEvent<VisionWorkerResponse>) => this.onWorkerMessage(event.data);
    this.schedule();
    return backend;
  }

  /** The <video> to sample; null pauses sampling (camera off). */
  attach(video: HTMLVideoElement | null): void {
    this.video = video;
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.worker) {
      this.post({ type: 'close' });
      // Give the worker a moment to free the model, then make sure it is gone.
      const worker = this.worker;
      setTimeout(() => worker.terminate(), 500);
    }
    this.worker = null;
    this.video = null;
  }

  private post(message: VisionWorkerRequest, transfer: Transferable[] = []): void {
    this.worker?.postMessage(message, transfer);
  }

  private schedule(): void {
    if (this.stopped) return;
    const interval = sampleIntervalMs(this.options.currentState(), this.degradeLevel);
    this.timer = setTimeout(() => {
      void this.tick().finally(() => this.schedule());
    }, interval);
  }

  private async tick(): Promise<void> {
    const video = this.video;
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    // A result that never came back (worker hung) must not block sampling forever.
    if (this.inFlight && performance.now() - this.inFlight.capturedAt > STALE_FRAME_MS) this.inFlight = null;
    if (this.inFlight) {
      this.droppedFrames += 1;
      return;
    }
    const width = Math.min(frameWidth(this.degradeLevel), video.videoWidth);
    const height = Math.round((video.videoHeight / video.videoWidth) * width);
    const capturedAt = performance.now();
    const id = this.nextId++;
    this.inFlight = { id, capturedAt };
    try {
      const bitmap = await createImageBitmap(video, { resizeWidth: width, resizeHeight: height, resizeQuality: 'low' });
      if (this.stopped || !this.worker) {
        bitmap.close();
        return;
      }
      this.post({ type: 'frame', id, bitmap, timestamp: capturedAt }, [bitmap]);
    } catch {
      this.inFlight = null;
      this.droppedFrames += 1;
    }
  }

  private onWorkerMessage(message: VisionWorkerResponse): void {
    if (message.type !== 'result' || !this.inFlight || message.id !== this.inFlight.id) return;
    const { capturedAt } = this.inFlight;
    this.inFlight = null;
    this.averageInferenceMs = this.averageInferenceMs
      ? this.averageInferenceMs * 0.8 + message.inferenceMs * 0.2
      : message.inferenceMs;
    const interval = sampleIntervalMs(this.options.currentState(), this.degradeLevel);
    this.degradeLevel = nextDegradeLevel(this.degradeLevel, this.averageInferenceMs, interval);
    this.options.onFrame({ measure: message.measure, capturedAt });
  }
}
