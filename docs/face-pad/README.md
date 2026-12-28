# Passive presentation attack detection (experimental)

The Face unlock branch replaces the two legacy PAD classifiers with MiniFASNetV2. The Human identity descriptor, stored enrollment format, signed one-time device challenge, camera lifecycle, and optional hands-free controls are unchanged. No mandatory blink, head turn, hand movement or speech. Raw frames and descriptors are processed locally.

## Install and run
From the repository root, run `npm run setup:face-pad` once on a machine with access to npm and GitHub Releases, then restart Vite. On Windows use `npm.cmd` if PowerShell blocks npm.ps1. The installer requires Node 20+ and the system tar command; it obtains the pinned ONNX Runtime Web package and verifies the exact SHA-256 of the model before writing local public assets. Do the same before building a deployment; upload the resulting public assets with the build. Missing or corrupt weights fail closed. No third-party CDN is accessed during scanning.

## Model contract and sources
- Original model: https://github.com/minivision-ai/Silent-Face-Anti-Spoofing (Apache-2.0).
- ONNX conversion and release: https://github.com/yakhyo/face-anti-spoofing (Apache-2.0).
- Runtime: https://github.com/microsoft/onnxruntime (MIT), pinned 1.22.0; its license is copied by the installer.
- MiniFASNetV2.onnx, 1,743,581 bytes, SHA-256 b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907.
- The converter's ONNX inference script specifies 2.7x expanded bounded camera crop, 80x80, OpenCV channel order, unnormalized float32, NCHW; softmax of three logits and genuine class index 1. No adaptive score inversion.
- Both descriptor and PAD read the same raw snapshot. One Human detection per frame replaces the previous two detections.

## Verification
The provisional operating point requires eight or more scored frames over two seconds, all retained frames scored, mean genuine probability at least 0.80 and at least 75% individually at least 0.80, no frame below 0.50. Identity matching is separate and unchanged. A high score is not an independently calibrated security guarantee. The detector was trained with other cameras; actual false rejection and attack resistance need evaluation on the target webcam. Client-side model checks are not a hardware-backed proof of user presence.

Before a demo, test genuine sign-up and repeat sign-in; another person; printed photo and display replay; blocked camera; missing model; cancellation/retry; enrollment preservation and profile restoration. Test gesture, gaze and voice access separately. Keep email sign-in available. Do not weaken security thresholds just to make an individual scan pass. The proof-of-device and face models do not replace production-grade WebAuthn user verification or independently evaluated PAD.
