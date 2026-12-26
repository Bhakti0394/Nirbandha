/**
 * Browser face matching engine.
 *
 * The library (@vladmandic/human, MIT) is loaded with a dynamic import only
 * after the user activates the face card, so no auth page downloads the models
 * until then. Model files are bundled from /public/models/human (no CDN).
 *
 * Face frames stay in memory: nothing from the camera is uploaded, logged or
 * stored. Only the numeric embedding can be kept, and only in IndexedDB.
 */

export type FaceFrame = {
  /** Whether one face is in view. */
  face: boolean;
  /** Numeric face embedding when the model produced one. */
  embedding?: number[] | undefined;
  /** Whether this frame shows a blink (closed eye). */
  blinking: boolean;
  /** Built-in anti-spoof confidence (1 = real person, 0 = likely spoof). */
  real?: number | undefined;
  /** Built-in liveness confidence when the model provides it. */
  live?: number | undefined;
};

export interface FaceEngine {
  detect(video: HTMLVideoElement): Promise<FaceFrame>;
  dispose(): void;
}

type FaceTestSeam = {
  detect?: (video: HTMLVideoElement) => Promise<FaceFrame> | FaceFrame;
};

function testSeam(): FaceTestSeam | undefined {
  return (globalThis as unknown as { __NIRBANDHA_FACE_TEST__?: FaceTestSeam })
    .__NIRBANDHA_FACE_TEST__;
}

const MODEL_BASE = "/models/human/";

let enginePromise: Promise<FaceEngine> | null = null;

export function loadFaceEngine(): Promise<FaceEngine> {
  if (!enginePromise) {
    enginePromise = createEngine().catch((error) => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

async function createEngine(): Promise<FaceEngine> {
  // Test seam: a Playwright test can mock the matcher without loading models.
  if (typeof testSeam()?.detect === "function") {
    return {
      detect: (video) => Promise.resolve(testSeam()!.detect!(video)),
      dispose() {},
    };
  }
  const { Human } = await import("@vladmandic/human");
  const human = new Human({
    modelBasePath: MODEL_BASE,
    backend: "webgl",
    face: {
      enabled: true,
      detector: { modelPath: "blazeface.json", maxDetected: 1, minConfidence: 0.75 },
      mesh: { enabled: true },
      description: { enabled: true, minConfidence: 0.5, skipFrames: 0 },
      emotion: { enabled: false },
      iris: { enabled: false },
      gear: { enabled: false },
      // Built-in anti-spoof model (antispoof.json/bin, 861,811 bytes).
      antispoof: { enabled: true },
      liveness: { enabled: false },
    },
    gesture: { enabled: true },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
    segmentation: { enabled: false },
  });
  await human.load();

  return {
    async detect(video) {
      const seam = testSeam();
      if (seam && typeof seam.detect === "function") {
        return seam.detect(video);
      }
      const result = await human.detect(video);
      const face = result.face?.[0];
      if (!face) return { face: false, blinking: false };
      const gestures = (result.gesture ?? []) as Array<{ gesture?: string }>;
      const blinked = gestures.some((item) => /^blink (left|right) eye$/.test(item.gesture ?? ""));
      const faceBlink = Number((face as unknown as { blink?: number }).blink ?? 0);
      const embedding =
        Array.isArray(face.embedding) && face.embedding.length
          ? face.embedding.map(Number)
          : undefined;
      const real = typeof face.real === "number" ? face.real : undefined;
      const live = typeof face.live === "number" ? face.live : undefined;
      return { face: true, embedding, blinking: blinked || faceBlink > 0.6, real, live };
    },
    dispose() {
      // The shared engine stays loaded for the next scan on this page.
    },
  };
}

/** Start the camera. Call only after the user activates the face card. */
export async function openCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot open a camera.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // Autoplay can fail in some browsers; frames still arrive once playing starts.
  }
  return stream;
}

export function closeCamera(stream: MediaStream | null, video?: HTMLVideoElement | null) {
  if (stream) {
    for (const track of stream.getTracks()) track.stop();
  }
  if (video) {
    try {
      video.pause();
    } catch {
      // ignore
    }
    video.srcObject = null;
  }
}
