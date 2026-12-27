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
  faces?: number | undefined;
  landmarks?: { x: number; y: number }[] | undefined;
  widthRatio?: number | undefined;
  brightness?: number | undefined;
  sharpness?: number | undefined;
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
  if (!import.meta.env.DEV) return undefined;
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
    backend: "wasm",
    // Authentication needs fresh detections, rather than the library\'s video-result cache.
    cacheSensitivity: 0,
    face: {
      enabled: true,
      detector: { modelPath: "blazeface.json", maxDetected: 2, minConfidence: 0.75, skipFrames: 0, skipTime: 0 },
      mesh: { enabled: true },
      description: { enabled: true, minConfidence: 0.5, skipFrames: 0, skipTime: 0 },
      emotion: { enabled: false },
      iris: { enabled: false },
      gear: { enabled: false },
      // Built-in anti-spoof model (antispoof.json/bin, 861,811 bytes).
      antispoof: { enabled: true, skipFrames: 0, skipTime: 0 },
      // Independent camera-presentation model, bundled locally with its license.
      liveness: { enabled: true, modelPath: "liveness.json", skipFrames: 0, skipTime: 0 },
    },
    // Passive liveness uses the classifier, not blink/gesture recognition.
    gesture: { enabled: false },
    body: { enabled: false },
    hand: { enabled: false },
    object: { enabled: false },
    segmentation: { enabled: false },
  });
  await human.load();
  let detectionInProgress = false;

  return {
    async detect(video) {
      const seam = testSeam();
      if (seam && typeof seam.detect === "function") {
        return seam.detect(video);
      }
      // A timeout or cancelled scan cannot start overlapping inference on this model.
      if (detectionInProgress) throw new Error("Face scanner is finishing an earlier frame.");
      detectionInProgress = true;
      let result: Awaited<ReturnType<typeof human.detect>>;
      try { result = await human.detect(video); }
      finally { detectionInProgress = false; }
      const faces = result.face ?? [];
      const face = faces[0];
      if (!face || faces.length !== 1) return { face: false, faces: faces.length, blinking: false };
      const gestures = (result.gesture ?? []) as Array<{ gesture?: string }>;
      const blinked = gestures.some((item) => /^blink (left|right) eye$/.test(item.gesture ?? ""));
      const faceBlink = Number((face as unknown as { blink?: number }).blink ?? 0);
      const embedding =
        Array.isArray(face.embedding) && face.embedding.length
          ? face.embedding.map(Number)
          : undefined;
      const real = typeof face.real === "number" ? face.real : undefined;
      const live = typeof face.live === "number" ? face.live : undefined;
      const rawMesh = (face as unknown as { mesh?: number[][] }).mesh ?? [];
      const width = video.videoWidth || 1;
      const height = video.videoHeight || 1;
      const landmarks = rawMesh.filter((point) => Number.isFinite(point[0]) && Number.isFinite(point[1]))
        .map((point) => ({ x: point[0]! / width, y: point[1]! / height }));
      const xs = landmarks.map((point) => point.x);
      const box = (face as unknown as { box?: number[] }).box;
      const widthRatio = xs.length ? Math.max(...xs) - Math.min(...xs) : typeof box?.[2] === "number" ? box[2] / width : undefined;
      const quality = measureFrame(video);
      return { face: true, faces: 1, embedding, blinking: blinked || faceBlink > 0.6, real, live, landmarks, widthRatio, ...quality };
    },
    dispose() {
      // The shared engine stays loaded for the next scan on this page.
    },
  };
}

let qualityCanvas: HTMLCanvasElement | null = null;
function measureFrame(video: HTMLVideoElement): { brightness?: number; sharpness?: number } {
  if (!video.videoWidth || !video.videoHeight) return {};
  qualityCanvas ??= document.createElement("canvas");
  qualityCanvas.width = 64;
  qualityCanvas.height = 48;
  const ctx = qualityCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return {};
  try {
    ctx.drawImage(video, 0, 0, 64, 48);
    const data = ctx.getImageData(0, 0, 64, 48).data;
    let sum = 0, delta = 0, prev = 0;
    for (let i = 0; i < data.length; i += 4) {
      const luminance = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
      sum += luminance;
      if (i > 0 && (i / 4) % 64 !== 0) delta += Math.abs(luminance - prev);
      prev = luminance;
    }
    return { brightness: sum / (64 * 48), sharpness: delta / (63 * 48) };
  } catch { return {}; }
  finally { ctx.clearRect(0, 0, 64, 48); }
}

/** Start the camera. Call only after the user activates the face card. */
export async function openCamera(video: HTMLVideoElement, isCurrent: () => boolean = () => true, onStream?: (stream: MediaStream) => void): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot open a camera.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
  if (!isCurrent()) {
    closeCamera(stream);
    throw new Error("Camera request cancelled.");
  }
  video.srcObject = stream;
  onStream?.(stream);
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
