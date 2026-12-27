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

import { presentationForFace } from "./face-analysis";
import { LIVENESS_INPUT_SIZE, cameraLivenessInput, realLivenessProbability } from "./camera-liveness";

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
  // Load through Human, but execute the camera model with its own training contract.
  const loadedLivenessGraph = human.models.models["liveness"];
  if (!loadedLivenessGraph) throw new Error("Camera liveness model is unavailable.");
  const livenessGraph = loadedLivenessGraph;
  const livenessCrop = document.createElement("canvas");
  livenessCrop.width = LIVENESS_INPUT_SIZE;
  livenessCrop.height = LIVENESS_INPUT_SIZE;
  let detectionInProgress = false;
  // Both passes read the exact same camera frame, not different points in time.
  const snapshot = document.createElement("canvas");

  async function cameraLiveness(frame: HTMLCanvasElement, box: readonly number[] | undefined): Promise<number | undefined> {
    if (!box || box.length < 4 || !box.slice(0, 4).every(Number.isFinite)) return undefined;
    const left = Math.max(0, Math.floor(box[0]!));
    const top = Math.max(0, Math.floor(box[1]!));
    const right = Math.min(frame.width, Math.ceil(box[0]! + box[2]!));
    const bottom = Math.min(frame.height, Math.ceil(box[1]! + box[3]!));
    if (right <= left || bottom <= top) return undefined;
    const ctx = livenessCrop.getContext("2d", { willReadFrequently: true });
    if (!ctx) return undefined;
    try {
      // The model was trained on OpenCV face crops: BGR, scaled to [0,1].
      // Do not equalize this crop or invert an arbitrary score to make a scan pass.
      ctx.drawImage(frame, left, top, right - left, bottom - top, 0, 0, LIVENESS_INPUT_SIZE, LIVENESS_INPUT_SIZE);
      const pixels = cameraLivenessInput(ctx.getImageData(0, 0, LIVENESS_INPUT_SIZE, LIVENESS_INPUT_SIZE).data);
      if (!pixels) return undefined;
      const input = human.tf.tensor4d(pixels, [1, LIVENESS_INPUT_SIZE, LIVENESS_INPUT_SIZE, 3], "float32");
      let output: ReturnType<typeof livenessGraph.execute> | undefined;
      try {
        output = livenessGraph.execute(input);
        const tensors = Array.isArray(output) ? output : [output];
        if (tensors.length !== 1 || !tensors[0]) return undefined;
        return realLivenessProbability(await tensors[0].data());
      } finally {
        input.dispose();
        if (output) for (const tensor of Array.isArray(output) ? output : [output]) tensor.dispose();
        pixels.fill(0);
      }
    } finally {
      ctx.clearRect(0, 0, LIVENESS_INPUT_SIZE, LIVENESS_INPUT_SIZE);
    }
  }

  return {
    async detect(video) {
      const seam = testSeam();
      if (seam && typeof seam.detect === "function") {
        return seam.detect(video);
      }
      // A timeout or cancelled scan cannot start overlapping inference on this model.
      if (detectionInProgress) throw new Error("Face scanner is finishing an earlier frame.");
      detectionInProgress = true;
      try {
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) return { face: false, blinking: false };
        if (snapshot.width !== width) snapshot.width = width;
        if (snapshot.height !== height) snapshot.height = height;
        const context = snapshot.getContext("2d");
        if (!context) throw new Error("Camera frame is unavailable.");
        context.drawImage(video, 0, 0, width, height);
        // Keep the original descriptor pipeline so existing templates still match.
        // Human merges overrides into its current configuration: set both modes explicitly.
        const result = await human.detect(snapshot, {
          filter: { enabled: true, equalization: false, autoBrightness: false, brightness: 0 },
          face: { detector: { rotation: false }, description: { enabled: true },
            antispoof: { enabled: false }, liveness: { enabled: false } },
        });
        const faces = result.face ?? [];
        const face = faces[0];
        if (!face || faces.length !== 1) return { face: false, faces: faces.length, blinking: false };
        const embedding = Array.isArray(face.embedding) && face.embedding.length
          ? face.embedding.map(Number) : undefined;
        const rawMesh = face.mesh ?? [];
        const landmarks = rawMesh.filter(point => Number.isFinite(point[0]) && Number.isFinite(point[1]))
          .map(point => ({ x: point[0]! / width, y: point[1]! / height }));
        const xs = landmarks.map(point => point.x);
        const box = face.box;
        const widthRatio = xs.length ? Math.max(...xs) - Math.min(...xs) : typeof box?.[2] === "number" ? box[2] / width : undefined;
        const quality = measureFrame(snapshot, box);
        // Keep the normalized real-face classifier. Camera liveness has a different
        // training contract, so it uses the original BGR face crop from this same snapshot.
        const presentation = await human.detect(snapshot, {
          filter: { enabled: true, equalization: true, autoBrightness: false, brightness: 0 },
          face: { detector: { rotation: true }, description: { enabled: false },
            antispoof: { enabled: true }, liveness: { enabled: false } },
        });
        const presentationFaces = presentation.face ?? [];
        if (presentationFaces.length > 1) return { face: false, faces: presentationFaces.length, blinking: false };
        const evidence = presentationForFace(box, presentationFaces);
        // Only pair scores when the original and normalized detections are the same face.
        const live = evidence.real !== undefined ? await cameraLiveness(snapshot, box) : undefined;
        return { face: true, faces: 1, embedding, blinking: false, real: evidence.real, live, landmarks, widthRatio, ...quality };
      } finally {
        // Never retain a raw camera frame beyond inference, including cancelled/failed scans.
        snapshot.getContext("2d")?.clearRect(0, 0, snapshot.width, snapshot.height);
        detectionInProgress = false;
      }
    },
    dispose() {
      // The shared engine stays loaded for the next scan on this page.
    },
  };
}

let qualityCanvas: HTMLCanvasElement | null = null;
function measureFrame(frame: HTMLCanvasElement, box?: readonly number[]): { brightness?: number; sharpness?: number } {
  if (!frame.width || !frame.height || !box || box.length < 4) return {};
  const left = Math.max(0, Math.floor(box[0]!));
  const top = Math.max(0, Math.floor(box[1]!));
  const right = Math.min(frame.width, Math.ceil(box[0]! + box[2]!));
  const bottom = Math.min(frame.height, Math.ceil(box[1]! + box[3]!));
  if (!(right > left && bottom > top)) return {};
  qualityCanvas ??= document.createElement("canvas");
  qualityCanvas.width = 64;
  qualityCanvas.height = 48;
  const ctx = qualityCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return {};
  try {
    ctx.drawImage(frame, left, top, right - left, bottom - top, 0, 0, 64, 48);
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
    video: { facingMode: "user", width: { ideal: 960 }, height: { ideal: 720 } },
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
