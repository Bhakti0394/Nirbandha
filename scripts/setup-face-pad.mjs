import { createHash } from "node:crypto";
import { mkdtemp, mkdir, writeFile, readdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const version = "1.22.0";
const hash = "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907";
const url = "https://github.com/yakhyo/face-anti-spoofing/releases/download/weights/MiniFASNetV2.onnx";
const output = resolve("public/models/minifasnet");
const runtimeLicense = resolve("docs/face-pad/LICENSE-onnxruntime.txt");
const temp = await mkdtemp(join(tmpdir(), "nirbandha-pad-"));
const run = (executable, args) => {
  const result = spawnSync(executable, args, { stdio: "inherit", cwd: temp });
  if (result.error || result.status !== 0) throw result.error ?? new Error("Setup command failed: " + executable);
};
try {
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error("Run this script using npm run setup:face-pad.");
  console.log("Downloading pinned ONNX Runtime Web " + version + "...");
  run(process.execPath, [npm, "pack", "--silent", "onnxruntime-web@" + version, "--ignore-scripts", "--pack-destination", temp]);
  run("tar", ["-xzf", "onnxruntime-web-" + version + ".tgz"]);
  const dist = join(temp, "package", "dist");
  const files = await readdir(dist);
  const runtime = ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"];
  if (!runtime.every(name => files.includes(name))) {
    throw new Error("Pinned runtime package is missing required WASM assets.");
  }
  console.log("Downloading and verifying MiniFASNetV2 model...");
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error("Model download failed: HTTP " + response.status);
  const weights = Buffer.from(await response.arrayBuffer());
  if (weights.length !== 1743581 || createHash("sha256").update(weights).digest("hex") !== hash) {
    throw new Error("Model checksum mismatch; refusing to install.");
  }
  await mkdir(output, { recursive: true });
  for (const name of runtime) await copyFile(join(dist, name), join(output, name));
  await copyFile(runtimeLicense, join(output, "ONNX-RUNTIME-LICENSE.txt"));
  await writeFile(join(output, "MiniFASNetV2.onnx"), weights);
  console.log("Face PAD assets installed. Restart the development server.");
} finally {
  await rm(temp, { recursive: true, force: true });
}
