// Captures the home dashboard in light, dark and contrast at 1440, 768 and 390.
// Usage: node scripts/capture-home.mjs <output-dir> [path=/dashboard]
import fs from "node:fs";
import path from "node:path";
import {
  BASE_URL,
  applyTheme,
  cleanupE2eMongo,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  setViewport,
  signIn,
  startServer,
  stopServer,
  waitForHydration,
} from "../e2e/common.mjs";

const outDir = path.resolve(process.argv[2] || "docs/audit/home-before");
const rawPath = process.argv[3] || "dashboard";
const targetPath = rawPath === "root" ? "/" : rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
fs.mkdirSync(outDir, { recursive: true });

const THEMES = [
  { label: "light", theme: "light", highContrast: false },
  { label: "dark", theme: "dark", highContrast: false },
  { label: "contrast", theme: "light", highContrast: true },
];
const VIEWPORTS = [
  { label: "1440", width: 1440, height: 900 },
  { label: "768", width: 768, height: 900 },
  { label: "390", width: 390, height: 844 },
];

const dbPath = freshDbPath("home-capture");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
for (const route of ["/login?role=candidate", "/", "/dashboard"]) {
  await fetch(`${BASE_URL}${route}`).catch(() => {});
}
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await signIn(context, "candidate", targetPath);
  for (const viewport of VIEWPORTS) {
    await setViewport(page, viewport.width, viewport.height);
    for (const t of THEMES) {
      await applyTheme(page, t.theme, t.highContrast);
      await gotoReady(page, `${BASE_URL}${targetPath}`);
      await waitForHydration(page, 500);
      const file = path.join(outDir, `${t.label}-${viewport.label}.png`);
      await page.screenshot({ path: file, fullPage: true });
      console.log(`saved ${path.relative(process.cwd(), file)}`);
    }
  }
  await context.close();
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}
