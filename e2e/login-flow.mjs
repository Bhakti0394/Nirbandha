import {
  BASE_URL,
  CREDENTIALS,
  findChrome,
  freshDbPath,
  gotoReady,
  seedDemoDb,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";
import { chromium } from "playwright-core";

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const GUIDE_KEY = "nirbandha:guide-seen-v1";
const MATCH_EMBEDDING = [0.1234567, 0, 0, 0, 0];

async function prepareContext(context, withCamera = false) {
  await context.addInitScript(
    ({ guideKey, match }) => {
      try {
        localStorage.setItem(guideKey, "1");
      } catch {}
      window.__FACE_TEST_CFG__ = { embedding: match, face: true, blink: true };
      window.__NIRBANDHA_FACE_TEST__ = {
        detect: () => {
          const cfg = window.__FACE_TEST_CFG__ || {};
          return {
            face: cfg.face !== false,
            embedding: cfg.embedding || match,
            blinking: cfg.blink === true,
          };
        },
      };
    },
    { guideKey: GUIDE_KEY, match: MATCH_EMBEDDING },
  );
}

async function launchBrowser() {
  return chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: [
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
}

async function main() {
  const dbPath = freshDbPath("login-flow");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  try {
    // 1. Signed out: / redirects to /login
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await prepareContext(ctx);
    const page = await ctx.newPage();
    await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/login/, { timeout: 15000 });
    check("signed out / redirects to /login", new URL(page.url()).pathname === "/login", page.url());

    // 2. Signed out protected route -> /login?redirect
    await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/login/, { timeout: 15000 });
    const u = new URL(page.url());
    check(
      "protected route redirects to /login with redirect param",
      u.pathname === "/login" && u.searchParams.get("redirect") === "/dashboard",
      page.url(),
    );

    // 3. Email sign-in as user -> dashboard
    await gotoReady(page, `${BASE_URL}/login?role=candidate`);
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", CREDENTIALS.candidate.password);
    await page.locator('button[type="submit"]', { hasText: /Sign in as user/i }).click();
    await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
      timeout: 20000,
    });
    check("email sign-in as user reaches dashboard", new URL(page.url()).pathname !== "/login", page.url());

    // 4. Wrong password shows alert
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login?role=candidate`);
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", "wrongpassword1");
    await page.locator('button[type="submit"]', { hasText: /Sign in as user/i }).click();
    await page.waitForTimeout(1500);
    const alertText = await page.evaluate(() => document.querySelector('[role="alert"]')?.textContent?.trim());
    check("wrong password shows role=alert", Boolean(alertText), alertText || "");

    // 5. Employer toggle and employer sign-in
    await gotoReady(page, `${BASE_URL}/login?role=employer`);
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    const employerSelected = await page.evaluate(
      () => document.querySelector('.auth-tab[aria-pressed="true"]')?.textContent?.trim(),
    );
    check("employer toggle selected for role=employer", /Employer portal/i.test(employerSelected || ""), employerSelected || "");
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    await page.fill("#email", CREDENTIALS.employer.email);
    await page.fill("#password", CREDENTIALS.employer.password);
    await page.locator('button[type="submit"]', { hasText: /Sign in as employer/i }).click();
    await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
      timeout: 20000,
    });
    check("employer sign-in reaches employer area", new URL(page.url()).pathname !== "/login", page.url());

    // 6. Face sign-in with fake camera + mocked matcher -> dashboard
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1000);
    // enroll a face first via sign-up flow on a fresh context to bind device
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["camera"] });
    await prepareContext(ctx2);
    const page2 = await ctx2.newPage();
    await gotoReady(page2, `${BASE_URL}/login?mode=register&role=candidate`);
    await page2.waitForSelector(".face-scan-btn");
    await page2.waitForTimeout(1000);
    await page2.fill("#face-name", "Face Tester");
    await page2.locator(".face-scan-btn").click();
    await page2.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
      timeout: 25000,
    });
    // now sign in with face
    await ctx2.clearCookies();
    await gotoReady(page2, `${BASE_URL}/login`);
    await page2.waitForSelector(".face-scan-btn");
    await page2.waitForTimeout(1000);
    await page2.locator(".face-scan-btn").click();
    await page2.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
      timeout: 25000,
    });
    check("face sign-in reaches dashboard", new URL(page2.url()).pathname !== "/login", page2.url());
    await ctx2.close();

    // 7. Sign out -> /login
    // sign in fresh as candidate
    await gotoReady(page, `${BASE_URL}/login?role=candidate`);
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", CREDENTIALS.candidate.password);
    await page.locator('button[type="submit"]', { hasText: /Sign in as user/i }).click();
    await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, { timeout: 20000 });
    await gotoReady(page, `${BASE_URL}/dashboard`);
    const guideClose = page.getByRole("button", { name: /Close the guide|No thanks/i }).first();
    if (await guideClose.count()) await guideClose.click().catch(() => {});
    await page.waitForTimeout(300);
    await page.locator('button[aria-label^="Account menu"]').click();
    await page.waitForTimeout(300);
    const signOut = page.getByRole("menuitem", { name: /sign out/i }).first();
    if (await signOut.count()) {
      await signOut.click();
      await page.waitForURL(/\/login/, { timeout: 15000 });
      check("sign out goes to /login", new URL(page.url()).pathname === "/login", page.url());
    } else {
      check("sign out goes to /login", false, "no sign out button found");
    }

    // 8. Signed-in visit to /login -> dashboard
    // sign in again
    await gotoReady(page, `${BASE_URL}/login?role=candidate`);
    try { await page.waitForSelector("#email", { timeout: 2000 }); } catch { await page.getByRole("button", { name: /Use email/i }).click(); await page.waitForSelector("#email", { timeout: 30000 }); }
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", CREDENTIALS.candidate.password);
    await page.locator('button[type="submit"]', { hasText: /Sign in as user/i }).click();
    await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
      timeout: 20000,
    });
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForTimeout(1500);
    check("signed-in visit to /login redirects to dashboard", new URL(page.url()).pathname !== "/login", page.url());

    // 9. No fingerprint text/button on /login and sign-up
    for (const url of [`${BASE_URL}/login`, `${BASE_URL}/login?mode=register&role=candidate`]) {
      await gotoReady(page, url);
      await page.waitForTimeout(1200);
      const txt = await page.evaluate(() => document.body.innerText.toLowerCase());
      const hasFp =
        txt.includes("fingerprint") ||
        txt.includes("passkey") ||
        txt.includes("biometric sign-in") ||
        (await page.locator('button:has-text("Sign in with fingerprint")').count()) > 0;
      check(`no fingerprint/passkey text on ${url}`, !hasFp, hasFp ? "found fingerprint/passkey" : "");
    }

    await ctx.close();
  } finally {
    await browser.close();
    await stopServer(server);
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    for (const f of failed) console.log(` - ${f.name} ${f.detail}`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("login-flow crashed:", e);
  process.exitCode = 1;
});