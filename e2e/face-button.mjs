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

  await page.goto("http://127.0.0.1:8123/login?role=candidate", { waitUntil:"networkidle" });
  await page.waitForTimeout(2000);

  // Patch getUserMedia counter like face-auth does.
  await page.evaluate(() => {
    window.__GET_USER_MEDIA_CALLS__ = 0;
    if (navigator.mediaDevices && !window.__gumPatched) {
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (...args) => {
        window.__GET_USER_MEDIA_CALLS__ += 1;
        return real(...args);
      };
      window.__gumPatched = true;
    }
  });

  let navs = 0;
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) navs++; });
  const before = navs;
  await page.locator(".face-scan-btn").first().click();
  await page.waitForTimeout(4000);
  const afterClickNavs = navs - before;
  const gumCalls = await page.evaluate(() => window.__GET_USER_MEDIA_CALLS__ || 0);
  console.log("navigations after click:", afterClickNavs);
  console.log("getUserMedia calls after click:", gumCalls);
  if (afterClickNavs !== 0) { console.log("FAIL: reload after click"); process.exitCode = 1; }
  if (gumCalls === 0) { console.log("FAIL: camera did not open"); process.exitCode = 1; }

  await browser.close();
  await server.child?.kill?.();
  console.log("done");
}
main().catch((e) => { console.error(e); process.exit(1); });