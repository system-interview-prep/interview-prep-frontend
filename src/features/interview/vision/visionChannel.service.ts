import {
  VISION_SCHEMA_VERSION,
  type VisionCalibration,
  type VisionClientStatus,
  type VisionWireFrame,
} from './types';

export type VisionSender = (payload: Uint8Array) => Promise<void>;

/** Well under the agent's 64-frame / 32 KB message limit. */
export const MAX_BATCH_FRAMES = 20;
export const MAX_BATCH_DELAY_MS = 2000;

/**
 * Batches frames for the `intervia.vision.features` topic. Sending is
 * best-effort: a failed publish drops that batch (the rubric already treats
 * missing frames as missing, never as a low score) and never throws into the
 * interview room.
 */
export class VisionChannel {
  private frames: VisionWireFrame[] = [];
  private status: VisionClientStatus | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private closed = false;
  private readonly encoder = new TextEncoder();
  sentBatches = 0;
  failedBatches = 0;

  constructor(
    private readonly send: VisionSender,
    private readonly maxFrames = MAX_BATCH_FRAMES,
    private readonly maxDelayMs = MAX_BATCH_DELAY_MS,
  ) {}

  push(frame: VisionWireFrame, status: VisionClientStatus): void {
    if (this.closed) return;
    this.frames.push(frame);
    this.status = status;
    if (this.frames.length >= this.maxFrames) {
      void this.flush();
    } else if (this.timer === null) {
      this.timer = setTimeout(() => void this.flush(), this.maxDelayMs);
    }
  }

  /** A status change with no frame (camera off, inference failed). */
  async sendStatus(status: VisionClientStatus): Promise<void> {
    this.status = status;
    await this.flush(true);
  }

  async sendCalibration(calibration: VisionCalibration): Promise<void> {
    if (this.closed) return;
    await this.publish({
      type: 'vision.calibration',
      schema_version: VISION_SCHEMA_VERSION,
      smile_baseline: calibration.smileBaseline,
      smile_spread: calibration.smileSpread,
    });
  }

  async flush(force = false): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.closed || (!this.frames.length && !force) || !this.status) return;
    const frames = this.frames;
    this.frames = [];
    await this.publish({
      type: 'vision.features',
      schema_version: VISION_SCHEMA_VERSION,
      frames,
      status: this.status,
    });
  }

  /** Sends what is left, then refuses further frames. */
  async close(): Promise<void> {
    await this.flush();
    this.closed = true;
  }

  private async publish(message: Record<string, unknown>): Promise<void> {
    try {
      await this.send(this.encoder.encode(JSON.stringify(message)));
      this.sentBatches += 1;
    } catch {
      this.failedBatches += 1;
    }
  }
}
