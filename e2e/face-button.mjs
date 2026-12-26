import { chromium } from "playwright-core";
import { findChrome, freshDbPath, seedDemoDb, startServer } from "./common.mjs";

async function main() {
  const dbPath = freshDbPath("face-button");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--disable-gpu","--no-first-run","--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"],
  });
  const ctx = await browser.newContext({ viewport:{width:1280,height:800}, permissions:["camera"] });
  const page = await ctx.newPage();

  // 1. No main-frame navigation after clicking the face button.
  await page.goto("http://127.0.0.1:8123/login?role=candidate", { waitUntil:"networkidle" });
  await page.waitForTimeout(2000);
  let navs = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
  const before = navs;
  await page.locator(".face-scan-btn").first().click();
  await page.waitForTimeout(3000);
  const afterClickNavs = navs - before;
  console.log("navigations after click:", afterClickNavs);
  if (afterClickNavs !== 0) { console.log("FAIL: reload after click"); process.exitCode = 1; }

  // 2. Not-enrolled message.
  const msg = await page.locator(".face-status").textContent();
  console.log("not-enrolled msg:", msg?.trim());
  if (!msg?.includes("No face sign-in is set up on this device yet")) { console.log("FAIL: not-enrolled message"); process.exitCode = 1; }

  // 3. Camera denied -> email form shown. (Cannot easily deny in fake-ui; skip auto, manual.)
  await browser.close();
  await server.child?.kill?.();
  console.log("done");
}
main().catch((e) => { console.error(e); process.exit(1); });