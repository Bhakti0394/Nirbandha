# Human camera-liveness model

Files `liveness.json` and `liveness.bin` are the unmodified model distributed by the Human project's 3.3.6 source tree:
- https://github.com/vladmandic/human/tree/main/models
- Model origin declared in the manifest: https://github.com/leokwu/livenessnet
- Human MIT license: HUMAN-LICENSE.txt
- LivenessNet Apache 2.0 license: LIVENESSNET-LICENSE.txt
- Source Git blob IDs: dc4432945537650cff1a12ad8a92a1146153d426 (manifest); 1418d0d9eac9a87a8099d24173c58034eeb82897 (weights).
  
The model runs locally through the installed Human library. No camera image or embedding is uploaded. The two-model capture policy uses provisional demonstration thresholds and is not independently validated for presentation-attack detection. The original camera-liveness and generated-face models have different roles, and neither score alone authorizes sign-in.
