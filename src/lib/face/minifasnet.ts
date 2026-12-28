import { PAD_SIZE, padCrop, padInput, padLiveProbability } from "./minifasnet-input";

const BASE = "/models/minifasnet/";
const MODEL_HASH = "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907";

type Tensor = { data: ArrayLike<number>; dims: readonly number[]; dispose?: () => void };
type Session = {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
};
type Ort = {
  env: { wasm: { numThreads: number; proxy: boolean; wasmPaths: string } };
  Tensor: new (type: "float32", data: Float32Array, dims: number[]) => Tensor;
  InferenceSession: { create(bytes: Uint8Array, options: { executionProviders: string[] }): Promise<Session> };
};

export async function loadMiniFasNet() {
  const modulePath = BASE + "ort.wasm.min.mjs";
  const ort = await import(/* @vite-ignore */ modulePath) as Ort;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = BASE;
  const response = await fetch(BASE + "MiniFASNetV2.onnx");
  if (!response.ok) throw new Error("MiniFASNetV2 model is missing. Run npm run setup:face-pad.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  const checksum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
    .map(value => value.toString(16).padStart(2, "0")).join("");
  if (bytes.length !== 1743581 || checksum !== MODEL_HASH) throw new Error("MiniFASNetV2 integrity check failed.");
  const session = await ort.InferenceSession.create(bytes, { executionProviders: ["wasm"] });
  if (session.inputNames.length !== 1 || session.outputNames.length !== 1) throw new Error("Unexpected PAD model contract.");
  const inputName = session.inputNames[0]!, outputName = session.outputNames[0]!;
  const crop = document.createElement("canvas");
  crop.width = crop.height = PAD_SIZE;
  const ctx = crop.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Face PAD canvas is unavailable.");
  return async (frame: HTMLCanvasElement, box?: readonly number[]) => {
    const bounds = padCrop(box, frame.width, frame.height);
    if (!bounds) return undefined;
    let pixels: Float32Array | null = null;
    let input: Tensor | undefined;
    let outputs: Record<string, Tensor> | undefined;
    try {
      ctx.drawImage(frame, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, PAD_SIZE, PAD_SIZE);
      const rgba = ctx.getImageData(0, 0, PAD_SIZE, PAD_SIZE).data;
      pixels = padInput(rgba);
      rgba.fill(0);
      if (!pixels) return undefined;
      input = new ort.Tensor("float32", pixels, [1, 3, PAD_SIZE, PAD_SIZE]);
      outputs = await session.run({ [inputName]: input });
      const result = outputs[outputName];
      if (!result || result.dims.length !== 2 || result.dims[0] !== 1 || result.dims[1] !== 3) return undefined;
      return padLiveProbability(result.data);
    } finally {
      input?.dispose?.();
      if (outputs) for (const result of Object.values(outputs)) result.dispose?.();
      pixels?.fill(0);
      ctx.clearRect(0, 0, PAD_SIZE, PAD_SIZE);
    }
  };
}
