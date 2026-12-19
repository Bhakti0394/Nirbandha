/**
 * Accessibility Passport audit script.
 *
 * Captures the job page Passport at three widths (1440, 768, 390) in light,
 * dark and high-contrast modes with five candidate needs. Also runs axe on the
 * job page (after mode) and saves the raw results.
 *
 * Usage: node scripts/audit-passport.mjs --label after|before [--base URL] [--axe]
 */
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "docs", "audit", "screenshots");
mkdirSync(outDir, { recursive: true });

const args = process.argv.slice(2);
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const label = arg("label", "after");
const base = arg("base", "http://127.0.0.1:8080");
const jobId = arg("job", "demo-job-kaveri-analyst");
const runAxe = args.includes("--axe");
const url = `${base}/jobs/${jobId}`;

const chrome =
  process.env["AUDIT_CHROME"] || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const NEEDS = [
  "screen_reader", // met: listed on the demo listing
  "captioned_meetings", // not met: employer answer
  "step_free_access", // unknown
  "accessible_washrooms", // unknown
  "assistive_tech", // unknown
];

const MODES = {
  light: { theme: "light", highContrast: false },
  dark: { theme: "dark", highContrast: false },
  hc: { theme: "dark", highContrast: true },
};
const VIEWPORTS = [
  { name: "1440", width: 1440, height: 1200 },
  { name: "768", width: 768, height: 1200 },
  { name: "390", width: 390, height: 1400 },
];

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const axeResults = [];

for (const mode of Object.keys(MODES)) {
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
    });
    const state = {
      ...MODES[mode],
      fontSize: "medium",
      motion: "reduced",
      profile: { accessibilityPreferences: NEEDS },
    };
    await context.addInitScript((s) => {
      window.localStorage.setItem("accesspath:state:v5", JSON.stringify(s));
    }, state);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector("#passport-heading", { timeout: 20000 });
    // Dismiss the guided tour card so it does not cover the Passport.
    const noThanks = page.getByRole("button", { name: /no thanks/i });
    if (await noThanks.isVisible().catch(() => false)) await noThanks.click();
    await page.waitForTimeout(1200);

    const file = path.join(outDir, `${label}-job-${vp.name}-${mode}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(`saved ${path.relative(root, file)}`);

    if (label === "after" && runAxe && mode === "light") {
      const results = await new AxeBuilder({ page }).analyze();
      axeResults.push({
        viewport: vp.name,
        url,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.map((n) => ({ target: n.target, failureSummary: n.failureSummary })),
        })),
      });
      console.log(`axe ${vp.name}: ${results.violations.length} violation(s)`);
    }

    // Expanded state and keyboard focus ring, only once.
    if (label === "after" && mode === "light" && vp.name === "1440") {
      const firstUnknown = page
        .locator('[data-hands-free-read-target="passport"] li button[aria-expanded]')
        .nth(1);
      await firstUnknown.click();
      await page.waitForTimeout(300);
      await page.screenshot({
        path: path.join(outDir, `after-job-1440-expanded.png`),
        fullPage: true,
      });
      // Keyboard focus ring on a Passport row.
      await page.locator("#passport-heading").scrollIntoViewIfNeeded();
      await page
        .locator('[data-hands-free-read-target="passport"] li button[aria-expanded]')
        .first()
        .focus();
      await page.keyboard.press("Tab");
      await page.waitForTimeout(200);
      await page.locator('[data-hands-free-read-target="passport"]').screenshot({
        path: path.join(outDir, `after-job-1440-focus.png`),
      });
    }
    await context.close();
  }
}

if (axeResults.length) {
  const file = path.join(root, "docs", "audit", "axe-results.json");
  writeFileSync(file, JSON.stringify(axeResults, null, 2));
  console.log(`saved ${path.relative(root, file)}`);
}

await browser.close();

if (axeResults.some((r) => r.violations.length > 0)) {
  console.error("axe found violations");
  process.exitCode = 1;
}
