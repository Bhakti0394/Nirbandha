import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import path from "node:path";

const outDir = path.resolve("docs/audit/job-detail-before");
mkdirSync(outDir, { recursive: true });
const chrome =
  process.env["AUDIT_CHROME"] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const MODES = {
  light: { theme: "light", highContrast: false },
  dark: { theme: "dark", highContrast: false },
  hc: { theme: "dark", highContrast: true },
};
const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "768", width: 768, height: 1024 },
  { name: "390", width: 390, height: 844 },
];
const NEEDS = [
  "keyboard_friendly",
  "captioned_meetings",
  "remote_work",
  "flexible_hours",
  "quiet_workspace",
];
const jobId = process.argv[2] || "demo-job-meridian-backend";

const browser = await chromium.launch({ executablePath: chrome, headless: true });
for (const mode of Object.keys(MODES)) {
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    await context.addInitScript(
      (state) => {
        window.localStorage.setItem("accesspath:state:v5", JSON.stringify(state));
        window.localStorage.setItem("nirbandha:coach-strip-v1", "1");
        window.localStorage.setItem("nirbandha:coach-ask-v1", "1");
        window.localStorage.setItem("nirbandha:welcome-done-v1", "1");
      },
      {
        ...MODES[mode],
        fontSize: "medium",
        motion: "full",
        profile: { accessibilityPreferences: NEEDS },
      },
    );
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:8080/jobs/${jobId}`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("h1", { timeout: 30000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(600);
    const file = `job-detail-${vp.name}-${mode}.png`;
    await page.screenshot({ path: path.join(outDir, file), fullPage: true });
    console.log("captured", file);
    await context.close();
  }
}
await browser.close();
