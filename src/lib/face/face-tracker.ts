/**
 * MediaPipe FaceLandmarker wrapper for face sign-in / sign-up.
 *
 * Used only for tracking (face count, centering, blink). Heavy matching still
 * uses @vladmandic/human. A separate instance from eye-tracking; numFaces: 2.
 * Runs in the browser; no frames leave the device.
 */
import type { FaceLandmarker } from "@mediapipe/tasks-vision";

export type FaceTrackResult = {
  faces: number;
  blinkLeft: number;
  blinkRight: number;
  avgBlink: number;
  landmarks: { x: number; y: number }[] | null;
  ready: boolean;
  fps: number;
};

let landmarker: FaceLandmarker | null = null;
let loadingPromise: Promise<FaceLandmarker> | null = null;
let lastTime = -1;
let fpsFrames = 0;
let fpsStart = 0;
let fpsValue = 0;

export async function preloadFaceTracker(): Promise<void> {
  await getFaceTracker();
}

export async function getFaceTracker(): Promise<FaceLandmarker> {
  if (landmarker) return landmarker;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    const vision = await import("@mediapipe/tasks-vision");
    const fileset = await vision.FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm",
    );
    const modelAssetPath =
      "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
    let instance: FaceLandmarker;
    try {
      instance = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 2,
        outputFaceBlendshapes: true,
      });
    } catch {
      instance = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate: "CPU" },
        runningMode: "VIDEO",
        numFaces: 2,
        outputFaceBlendshapes: true,
      });
    }
    landmarker = instance;
    return instance;
  })();
  return loadingPromise;
}

export function releaseFaceTracker(): void {
  try {
    landmarker?.close();
  } catch {
    // ignore
  }
  landmarker = null;
  loadingPromise = null;
}

export async function trackFace(video: HTMLVideoElement): Promise<FaceTrackResult> {
  const lm = await getFaceTracker();
  const now = performance.now();
  if (now <= lastTime) lastTime = now - 1;
  lastTime = now;
  const result = lm.detectForVideo(video, now);
  const faces = result.faceLandmarks?.length ?? 0;
  const blend = result.faceBlendshapes?.[0]?.categories ?? [];
  const blinkLeft = blend.find((b) => b.categoryName === "eyeBlinkLeft")?.score ?? 0;
  const blinkRight = blend.find((b) => b.categoryName === "eyeBlinkRight")?.score ?? 0;
  const avgBlink = (blinkLeft + blinkRight) / 2;
  const landmarks = result.faceLandmarks?.[0]
    ? result.faceLandmarks[0].map((p) => ({ x: p.x, y: p.y }))
    : null;

  // FPS
  if (fpsStart === 0) fpsStart = now;
  fpsFrames += 1;
  const elapsed = now - fpsStart;
  if (elapsed >= 1000) {
    fpsValue = Math.round((fpsFrames * 1000) / elapsed);
    fpsFrames = 0;
    fpsStart = now;
  }

  return { faces, blinkLeft, blinkRight, avgBlink, landmarks, ready: true, fps: fpsValue };
}

export class BlinkDetector {
  private phase: "baseline" | "watching" | "closed" = "baseline";
  private baselineStart = 0;
  private samples: number[] = [];
  private baseline = 0.15;
  private closedAt = 0;
  private ready = false;
  public lastBlinkAt = 0;

  reset(): void {
    this.phase = "baseline";
    this.baselineStart = 0;
    this.samples = [];
    this.ready = false;
    this.closedAt = 0;
  }

  update(blinkScore: number, now: number): { ready: boolean; blink: boolean; closed: boolean } {
    if (this.phase === "baseline") {
      if (this.baselineStart === 0) this.baselineStart = now;
      if (blinkScore < 0.4) this.samples.push(blinkScore);
      if (now - this.baselineStart >= 500) {
        if (this.samples.length > 0) {
          this.baseline = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
        }
        this.ready = true;
        this.phase = "watching";
      }
      return { ready: this.ready, blink: false, closed: false };
    }

    const closeThreshold = Math.max(0.45, this.baseline + 0.35);
    const openThreshold = Math.max(0.25, this.baseline + 0.15);

    if (this.phase === "watching") {
      if (blinkScore >= closeThreshold) {
        this.phase = "closed";
        this.closedAt = now;
      }
      return { ready: true, blink: false, closed: blinkScore >= closeThreshold };
    }

    // closed
    const held = now - this.closedAt;
    if (blinkScore <= openThreshold) {
      const blink = held >= 100 && held <= 1500;
      if (blink) this.lastBlinkAt = now;
      this.phase = "watching";
      return { ready: true, blink, closed: false };
    }
    if (held > 1500) {
      this.phase = "watching";
    }
    return { ready: true, blink: false, closed: true };
  }
}
