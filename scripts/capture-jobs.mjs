// Captures the Jobs page and one Job detail page in light, dark and contrast
// at 1440, 768 and 390. Usage: node scripts/capture-jobs.mjs <output-dir>
import fs from "node:fs";
import path from "node:path";
import {
  BASE_URL,
  DEMO_JOB_ID,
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

const outDir = path.resolve(process.argv[2] || "docs/audit/jobs-v2-before");
fs.mkdirSync(outDir, { recursive: true });

const PAGES = [
  { label: "jobs", path: "/jobs" },
  { label: "job-detail", path: `/jobs/${DEMO_JOB_ID}` },
];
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

const dbPath = freshDbPath("jobs-capture");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
for (const page of PAGES) {
  await fetch(`${BASE_URL}${page.path}`).catch(() => {});
}
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await signIn(context, "candidate", "/jobs");
  for (const viewport of VIEWPORTS) {
    await setViewport(page, viewport.width, viewport.height);
    for (const t of THEMES) {
      await applyTheme(page, t.theme, t.highContrast);
      for (const target of PAGES) {
        await gotoReady(page, `${BASE_URL}${target.path}`);
        await waitForHydration(page, 700);
        const file = path.join(outDir, `${target.label}-${t.label}-${viewport.label}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`saved ${path.relative(process.cwd(), file)}`);
      }
    }
  }
  await context.close();
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}
