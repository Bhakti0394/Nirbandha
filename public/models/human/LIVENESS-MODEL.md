# Human camera-liveness model

Files `liveness.json` and `liveness.bin` are the unmodified model distributed by the Human project's 3.3.6 source tree:
- https://github.com/vladmandic/human/tree/main/models
- Model origin declared in the manifest: https://github.com/leokwu/livenessnet
- Human MIT license: HUMAN-LICENSE.txt
- LivenessNet Apache 2.0 license: LIVENESSNET-LICENSE.txt
- Source Git blob IDs: dc4432945537650cff1a12ad8a92a1146153d426 (manifest); 1418d0d9eac9a87a8099d24173c58034eeb82897 (weights).
  
The model runs locally through the installed Human library. No camera image or embedding is uploaded. The two-model capture policy uses provisional demonstration thresholds and is not independently validated for presentation-attack detection. The original camera-liveness and generated-face models have different roles, and neither score alone authorizes sign-in.

## Model-specific inference contract

- Source `train_liveness.py` and `liveness_demo.py` use OpenCV BGR crops, resize to 32 × 32, and divide by 255.
- The original `le.pickle` class metadata (read as data, not executed) lists `fake` at index 0 and `real` at index 1.
- The bundled graph has a two-unit softmax. Human 3.3.6's generic `src/face/liveness.ts` reads index 0 directly from its RGB crop. Nirbandha now executes the unmodified graph on a BGR crop of the same raw camera snapshot and explicitly reads index 1. The independent generated-face classifier continues using its normalized input. Both evidence signals and the original identity threshold remain required.
- For an integration sanity check, the bundled weights were evaluated using a NumPy implementation of the graph on six source `fake` examples (0, 200, 500, 1000, 1500, 2000) and eight source `real` examples (0, 200, 500, 1000, 1500, 2000, 2500, 3000). With BGR preprocessing, mean real-class probability was 0.270 for fake examples and 0.832 for real examples. With RGB preprocessing, the means were 0.155 and 0.226 respectively. These are source/training-set examples and not an independent evaluation of attack resistance or real-webcam performance. No dataset images are bundled.
- Source: https://github.com/leokwu/livenessnet (model origin, training and label encoder); https://github.com/vladmandic/human/blob/main/src/face/liveness.ts (wrapper).
