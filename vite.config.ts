// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
//
// or the app will break with duplicate plugins:
//
// - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//   nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//   React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
//
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.

import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Extra host names the dev server may answer to (for example a tunnel or a preview host).
// Set ALLOWED_HOSTS as a comma-separated list, e.g. ALLOWED_HOSTS=dev.example.com,tunnel.example.com
const allowedHosts = (process.env["ALLOWED_HOSTS"] ?? "")
  .split(",")
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  vite: {
    server: {
      allowedHosts,
    },
    optimizeDeps: {
      include: [
        "@vladmandic/human",
        "@tanstack/router-core",
        "@tanstack/router-core/isServer",
        "@tanstack/router-core/ssr/client",
        "seroval",
      ],
    },
    resolve: {
      alias: [{ find: /^punycode\/$/, replacement: "punycode" }],
    },
  },

  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts
    // (our SSR error wrapper).
    server: { entry: "server" },
  },

  // Cast nitro options as Record<string, unknown> because Nitro requires
  // punycode alias for Cloudflare SSR bundle, but Lovable config types omit alias.
  nitro: {
    alias: {
      "punycode/": "punycode",
    },
  } as Record<string, unknown>,
});
