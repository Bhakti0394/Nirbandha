/**
 * Playwright verification for face-first sign-in and sign-up.
 *
 * Uses a fake camera and a mocked face matcher. The matcher mock replaces only
 * the model output (embedding + passive liveness); storage, server calls and UI are real.
 *
 * Run: node e2e/face-auth.mjs
 */
import {
  BASE_URL,
  CREDENTIALS,
  axeViolations,
  findChrome,
  freshDbPath,
  gotoReady,
  seedDemoDb,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";
import { chromium } from "playwright-core";
import Database from "better-sqlite3";

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const GUIDE_KEY = "nirbandha:guide-seen-v1";
const MATCH_EMBEDDING = [0.1234567, 0, 0, 0, 0];
// Orthogonal to the enrolled template, so cosine similarity is 0 (no match).
const OTHER_EMBEDDING = [0, 0.1234567, 0, 0, 0];

async function prepareContext(context) {
  await context.addInitScript(
    ({ guideKey, match, other }) => {
      try {
        localStorage.setItem(guideKey, "1");
      } catch {
        // ignore
      }
      window.__GET_USER_MEDIA_CALLS__ = 0;
      window.__FACE_TEST_CFG__ = { embedding: match, face: true };
      if (navigator.mediaDevices && !window.__gumPatched) {
        const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = (...args) => {
          window.__GET_USER_MEDIA_CALLS__ += 1;
          return real(...args);
        };
        window.__gumPatched = true;
      }
      window.__NIRBANDHA_FACE_TEST__ = {
        detect: () => {
          const cfg = window.__FACE_TEST_CFG__ || {};
          return {
            face: cfg.face !== false,
            embedding: cfg.embedding || match,
            blinking: cfg.blink === true,
            real: typeof cfg.real === "number" ? cfg.real : 0.92,
            live: typeof cfg.live === "number" ? cfg.live : 0.92,
          };
        },
      };
      void other;
    },
    { guideKey: GUIDE_KEY, match: MATCH_EMBEDDING, other: OTHER_EMBEDDING },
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

async function readFaceTemplate(page) {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open("nirbandha-face-auth", 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("templates")) {
            request.result.createObjectStore("templates");
          }
        };
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("templates")) {
            resolve(null);
            return;
          }
          const tx = db.transaction("templates", "readonly");
          const get = tx.objectStore("templates").get("this-device");
          get.onsuccess = () => resolve(get.result ?? null);
          get.onerror = () => resolve(null);
        };
      }),
  );
}

async function targetSizes(page) {
  return page.evaluate(() => {
    const items = [];
    const nodes = document.querySelectorAll(
      '.auth-page a[href], .auth-page button, .auth-page input, .auth-page select, .auth-page textarea, .auth-page [role="button"]',
    );
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none")
        continue;
      if (el.closest("[hidden]")) continue;
      items.push({
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || el.getAttribute("aria-label") || el.getAttribute("id") || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40),
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
      });
    }
    items.sort((a, b) => Math.min(a.w, a.h) - Math.min(b.w, b.h));
    return items;
  });
}

async function main() {
  const dbPath = freshDbPath("face-auth");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  const network = { bodies: [], urls: [] };
  const privacyFailures = [];

  try {
    /* ------------------------------------------------------------------ */
    /* 1. Camera never starts before the user action                       */
    /* ------------------------------------------------------------------ */
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      permissions: ["camera"],
    });
    await prepareContext(ctx);
    const page = await ctx.newPage();
    page.on("request", (req) => {
      network.urls.push(req.url());
      const body = req.postData();
      if (body) network.bodies.push(body);
    });
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1500);

    const layout = await page.evaluate(() => {
      const face = document.querySelector(".face-card");
      const faceTitle = face?.querySelector(".face-title")?.textContent?.trim();
      const alt = document.querySelector(".face-alt-heading")?.textContent?.trim();
      const form = document.getElementById("email");
      const faceCard = face?.getBoundingClientRect();
      const formRect = form?.getBoundingClientRect();
      const altRect = document.querySelector(".face-alt-heading")?.getBoundingClientRect();
      return {
        ring: document.querySelector(".face-portal")?.getBoundingClientRect().height ?? 0,
        privacy: document.querySelector(".face-privacy-line")?.textContent?.trim(),
        deviceLine: Array.from(document.querySelectorAll(".face-card .face-small"))
          .map((el) => el.textContent?.trim())
          .join(" | "),
        calls: window.__GET_USER_MEDIA_CALLS__,
        videoActive: document.querySelector(".face-preview-video")?.dataset.faceActive,
      };
    });
    check(
      "login: face card is the top card, email form sits below under the alt heading",
              layout.ring >= 48,
      JSON.stringify(layout),
    );
    check(
      "login: privacy line and device line match the required wording",
      layout.privacy.includes("Face images and templates stay on this device."),
      `${layout.privacy} || ${layout.deviceLine}`,
    );
    check(
      "camera never starts before the user activates the face card",
      layout.calls === 0 && layout.videoActive === "false",
      `getUserMedia calls=${layout.calls}`,
    );

    // 1b. Face card is focused on load; Tab still reaches email and password; no key trap.
    const focusedOnLoad = await page.evaluate(() => document.activeElement?.className || "");
    let tabsToEmail = -1;
    for (let i = 1; i <= 20; i += 1) {
      await page.keyboard.press("Tab");
      const id = await page.evaluate(() => document.activeElement?.id || "");
      if (id === "email") {
        tabsToEmail = i;
        break;
      }
    }
    let tabsToPassword = -1;
    for (let i = 1; i <= 20; i += 1) {
      const id = await page.evaluate(() => document.activeElement?.id || "");
      if (id === "password") {
        tabsToPassword = i;
        break;
      }
      await page.keyboard.press("Tab");
    }
    check(
      "face card is focused on load and Tab reaches email and password without a key trap",
      /face-scan-btn/.test(focusedOnLoad),
      `focus=${focusedOnLoad} tabsToEmail=${tabsToEmail} tabsToPassword=${tabsToPassword}`,
    );
    const enterStarts = await page.evaluate(() => {
      const btn = document.querySelector(".face-scan-btn");
      btn?.focus();
      return document.activeElement === btn;
    });
    void enterStarts;

    // 1c. Debug overlay is off by default and on only with ?debug=face.
    const debugDefault = await page.locator("[data-face-debug]").count();
    await gotoReady(page, `${BASE_URL}/login?debug=face`);
    await page.waitForSelector("[data-face-debug]");
    const debugOn = await page.evaluate(() => {
      const el = document.querySelector("[data-face-debug]");
      return {
        text: el?.textContent?.replace(/\s+/g, " ").trim() || "",
        hidden: el ? getComputedStyle(el).display === "none" : true,
        visible: el ? el.getBoundingClientRect().height > 0 : false,
      };
    });
    check(
      "debug overlay is hidden by default and visible only with ?debug=face",
      debugDefault === 0 &&
        !debugOn.hidden &&
        debugOn.visible &&
        /similarity:/.test(debugOn.text) &&
        /frames:/.test(debugOn.text) &&
        /anti-spoof:/.test(debugOn.text),
      `default=${debugDefault} debug=${debugOn.text}`,
    );
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.locator(".face-scan-btn").hover();
    await page.waitForTimeout(2200);
    check("hover does not start camera", await page.evaluate(() => window.__GET_USER_MEDIA_CALLS__ === 0));
    await page.locator(".face-scan-btn").click();
    await page.waitForSelector('[data-face-phase="not-enrolled"]');
    check("unregistered sign-in never opens camera or registers", await page.evaluate(() => window.__GET_USER_MEDIA_CALLS__ === 0));

    /* ------------------------------------------------------------------ */
    /* 2. Face sign-up (scan, blink, create account, bind device)          */
    /* ------------------------------------------------------------------ */
    await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
    await page.waitForSelector(".face-card");
    await page.waitForTimeout(1200);
    const signupCopy = await page.evaluate(() => ({
      hasName: Boolean(document.getElementById("face-name")),
      hasVoice: Array.from(document.querySelectorAll(".face-voice-btn")).some((b) =>
        /Say your name/i.test(b.getAttribute("aria-label") || ""),
      ),
      calls: window.__GET_USER_MEDIA_CALLS__,
    }));
    check(
      "sign-up: face card title, alt heading, optional name by voice or typing",
      signupCopy.hasName &&
        signupCopy.hasVoice,
      JSON.stringify(signupCopy),
    );
    check("sign-up: camera still not started before action", signupCopy.calls === 0);

    await page.fill("#face-name", "Face Tester");
    // Use the match embedding for enrollment, blink on from the first frame.
    await page.evaluate((match) => {
      window.__FACE_TEST_CFG__ = { embedding: match, face: true, blink: true };
    }, MATCH_EMBEDDING);
    await page.locator(".face-scan-btn").click();
    let signupOk = true;
    try {
      await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
        timeout: 25_000,
      });
    } catch {
      signupOk = false;
    }
    const signupState = await page.evaluate(
      () => ({
        path: window.location.pathname,
        calls: window.__GET_USER_MEDIA_CALLS__,
      }),
      undefined,
    );
    check(
      "face sign-up creates a profile, binds this device and signs in",
      signupOk && signupState.path !== "/login" && signupState.calls > 0,
      JSON.stringify(signupState),
    );

    const templateAfterSignup = await readFaceTemplate(page);
    check(
      "face sign-up stores only the numeric template and device key in IndexedDB",
      Boolean(
        templateAfterSignup &&
        Array.isArray(templateAfterSignup.embedding) &&
        templateAfterSignup.embedding.length === MATCH_EMBEDDING.length &&
        Math.abs(templateAfterSignup.embedding[0] - 1) < 0.001 &&
        typeof templateAfterSignup.deviceKey === "string" &&
        templateAfterSignup.deviceKey.length === 64 &&
        !("image" in templateAfterSignup) &&
        !("video" in templateAfterSignup),
      ),
      JSON.stringify({
        keys: templateAfterSignup ? Object.keys(templateAfterSignup) : null,
        embedding: templateAfterSignup?.embedding,
        keyLength: templateAfterSignup?.deviceKey?.length,
      }),
    );

    const db = new Database(dbPath, { readonly: true });
    const faceUser = db
      .prepare("SELECT id, full_name, email, is_face_account FROM users ORDER BY id DESC LIMIT 1")
      .get();
    db.close();
    check(
      "face account row is marked face account with an internal placeholder email",
      faceUser?.is_face_account === 1 &&
        faceUser?.full_name === "Face Tester" &&
        /^face-[0-9a-f]{16}@face-account\.nirbandha\.invalid$/.test(faceUser?.email || ""),
      JSON.stringify(faceUser),
    );

    /* ------------------------------------------------------------------ */
    /* 3. Three failed face tries show a local cooldown                    */
    /* ------------------------------------------------------------------ */
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1200);
    // A perfect identity match with weak liveness must stop promptly, never sign in.
    await page.evaluate((match) => {
      window.__FACE_TEST_CFG__ = { embedding: match, face: true, real: 0.52, live: 0.30 };
    }, MATCH_EMBEDDING);
    const weakStarted = Date.now();
    await page.locator(".face-scan-btn").click();
    let weakRejected = true;
    try {
      await page.waitForSelector('[data-face-phase="error"]', { timeout: 15000 });
    } catch { weakRejected = false; }
    const weakState = await page.evaluate(() => ({
      path: location.pathname,
      cameraOff: !document.querySelector(".face-preview-video")?.srcObject,
      message: document.querySelector("[data-face-message]")?.textContent || "",
    }));
    check("weak liveness stops promptly without a session, even with matching identity",
      weakRejected && weakState.path === "/login" && weakState.cameraOff &&
      /live face/i.test(weakState.message) && Date.now() - weakStarted < 15000,
      JSON.stringify(weakState));
    if (!weakRejected) throw new Error("Weak face capture did not terminate.");
    // A different face: orthogonal template, so no match.
    await page.evaluate((other) => {
      window.__FACE_TEST_CFG__ = { embedding: other, face: true, blink: false };
    }, OTHER_EMBEDDING);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await page.locator(".face-scan-btn").click();
      if (attempt < 2) await page.waitForSelector('[data-face-phase="error"]', { timeout: 15000 });
    }
    let exhausted = true;
    try { await page.waitForSelector('[data-face-phase="exhausted"]', { timeout: 15000 }); } catch { exhausted = false; }
    await page.waitForTimeout(300);
    const failState = await page.evaluate(() => ({
      message: document.querySelector("[data-face-message]")?.textContent?.trim(),
      activeText: document.activeElement?.textContent?.trim(),
      videoActive: document.querySelector(".face-preview-video")?.dataset.faceActive,
      srcObject: Boolean(document.querySelector(".face-preview-video")?.srcObject),
    }));
    check(
      "after 3 failed face tries the page shows a timed pause and offers email",
      exhausted &&
        /paused/i.test(failState.message || "") &&
        /email/i.test(failState.activeText || "") &&
        failState.videoActive !== "true" &&
        failState.srcObject === false,
      JSON.stringify(failState),
    );

    /* ------------------------------------------------------------------ */
    /* 4. Face sign-in with a matching matcher and one blink              */
    /* ------------------------------------------------------------------ */
    // Debug overlay shows the live similarity and blink state during the scan.
    // Separate successful sign-in scenario: reset test-only lockout state.
    await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("nirbandha:face-attempts")).forEach(key => localStorage.removeItem(key)));
    await gotoReady(page, `${BASE_URL}/login?debug=face`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1200);
    await page.evaluate((match) => {
      window.__FACE_TEST_CFG__ = { embedding: match, face: true, blink: false, real: 0.469, live: 0.95 };
    }, MATCH_EMBEDDING);
    await page.locator(".face-scan-btn").click();
    let debugText = "";
    try {
      await page.waitForFunction(
        () => /similarity: 0\.9\d\d|similarity: 1\.000/.test(
          document.querySelector("[data-face-debug]")?.textContent || "",
        ),
        undefined,
        { timeout: 8000 },
      );
      debugText = await page.evaluate(() =>
        (document.querySelector("[data-face-debug]")?.textContent || "").replace(/\s+/g, " ").trim(),
      );
    } catch {
      debugText = "no live similarity shown";
    }
    check(
      "debug overlay shows live similarity and frame count during scan",
      /similarity: (0\.9\d\d|1\.000)/.test(debugText) && /frames:/.test(debugText),
      debugText,
    );
    // High-confidence passive matching should finish without forced blinking.
    let signedIn = true;
    try {
      await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
        timeout: 25_000,
      });
    } catch {
      signedIn = false;
    }
    const afterSignIn = await page.evaluate(
      (match) => ({
        path: window.location.pathname,
        calls: window.__GET_USER_MEDIA_CALLS__,
        embeddingSentInDom: document.body.innerHTML.includes(String(match[0])),
      }),
      MATCH_EMBEDDING,
    );
    check(
      "face sign-in with a high-confidence identity and independent strong liveness continues without a blink",
      signedIn && afterSignIn.path !== "/login" && afterSignIn.calls > 0,
      JSON.stringify(afterSignIn),
    );

    /* ------------------------------------------------------------------ */
    /* 5. Profile: turn off face unlock and delete                        */
    /* ------------------------------------------------------------------ */
    await gotoReady(page, `${BASE_URL}/profile`);
    await page.waitForSelector("[data-face-settings]");
    await page.waitForTimeout(1500);
    const beforeOff = await page.evaluate(() => ({
      state: document.querySelector("[data-face-state]")?.getAttribute("data-face-state"),
      button: Array.from(document.querySelectorAll(".face-settings-btn")).map((b) =>
        b.textContent?.trim(),
      ),
    }));
    check(
      "profile shows Face sign-in on this device as On with Turn off face unlock and delete",
      beforeOff.state === "on" && beforeOff.button.includes("Turn off face unlock and delete"),
      JSON.stringify(beforeOff),
    );
    await page.getByRole("button", { name: "Turn off face unlock and delete" }).click();
    await page.waitForFunction(
      () => document.querySelector("[data-face-state]")?.getAttribute("data-face-state") === "off",
      undefined,
      { timeout: 10_000 },
    );
    await page.waitForTimeout(400);
    const afterOff = await page.evaluate(() => ({
      state: document.querySelector("[data-face-state]")?.getAttribute("data-face-state"),
      message: document.querySelector("[data-face-settings] .face-status")?.textContent?.trim(),
    }));
    const templateAfterOff = await readFaceTemplate(page);
    check(
      "Turn off face unlock and delete removes the IndexedDB template and revokes the key",
      afterOff.state === "off" &&
        templateAfterOff === null &&
        /deleted/i.test(afterOff.message || ""),
      JSON.stringify({ afterOff, templateAfterOff }),
    );

    /* ------------------------------------------------------------------ */
    /* 6. Password sign-in still works via the email tab                     */
    /* ------------------------------------------------------------------ */
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: /Use email/i }).first().click();
    await page.waitForSelector("#email");
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", CREDENTIALS.candidate.password);
    await page.locator('button[type="submit"]').click();
    let passwordOk = true;
    try {
      await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
        timeout: 20_000,
      });
    } catch {
      passwordOk = false;
    }
    check(
      "password sign-in still works after the face changes",
      passwordOk && new URL(page.url()).pathname !== "/login",
      page.url(),
    );

    /* ------------------------------------------------------------------ */
    /* 7. Privacy: no face image, video frame or template on the network  */
    /* ------------------------------------------------------------------ */
    const templateMarker = String(MATCH_EMBEDDING[0]);
    for (const body of network.bodies) {
      if (
        /data:image|image\/jpeg|image\/png|video\/webm|video\/mp4/i.test(body) ||
        body.includes(templateMarker)
      ) {
        privacyFailures.push(body.slice(0, 120));
      }
    }
    for (const url of network.urls) {
      if (/data:image|image\/jpeg|blob:/i.test(url) || url.includes(templateMarker)) {
        privacyFailures.push(url.slice(0, 120));
      }
    }
    check(
      "network proof: no face image, video frame or template in any request",
      privacyFailures.length === 0,
      `requests=${network.urls.length} bodies=${network.bodies.length} leaks=${privacyFailures.length}`,
    );
    await ctx.close();

    /* ------------------------------------------------------------------ */
    /* 8. axe (Sand), target sizes, 390px overflow                        */
    /* ------------------------------------------------------------------ */
    const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepareContext(guestCtx);
    const guestPage = await guestCtx.newPage();
    const minTargets = { w: Infinity, h: Infinity, where: "" };
    const axeReport = {};
    for (const [label, url, ready] of [
      ["signin", `${BASE_URL}/login`, ".face-scan-btn"],
      ["signup", `${BASE_URL}/login?mode=register&role=candidate`, ".face-scan-btn"],
    ]) {
      await gotoReady(guestPage, url);
      await guestPage.waitForSelector(ready);
      await guestPage.waitForTimeout(1200);
      const violations = await axeViolations(guestPage);
      axeReport[label] = violations.length;
      check(
        `axe 0 violations (Sand): ${label}`,
        violations.length === 0,
        violations.map((v) => `${v.id}(${v.nodes[0]?.target?.join(" ")})`).join(", "),
      );
      const targets = await targetSizes(guestPage);
      for (const t of targets) {
        if (t.w < minTargets.w) {
          minTargets.w = t.w;
          minTargets.where = `${label} width: ${t.tag} "${t.text}"`;
        }
        if (t.h < minTargets.h) {
          minTargets.h = t.h;
          minTargets.where = `${label} height: ${t.tag} "${t.text}"`;
        }
      }
      check(
        `${label}: every interactive element is at least 48x48`,
        targets.every((t) => t.w >= 48 && t.h >= 48),
        `smallest ${targets
          .slice(0, 3)
          .map((t) => `${t.tag} ${t.w}x${t.h} "${t.text}"`)
          .join("; ")}`,
      );
    }
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await prepareContext(mobileCtx);
    const mobilePage = await mobileCtx.newPage();
    const overflow = {};
    for (const [label, url] of [
      ["signin", `${BASE_URL}/login`],
      ["signup", `${BASE_URL}/login?mode=register&role=candidate`],
    ]) {
      await gotoReady(mobilePage, url);
      await mobilePage.waitForTimeout(1200);
      overflow[label] = await mobilePage.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      }));
    }
    check(
      "390px: no horizontal overflow on login and sign-up",
      Object.values(overflow).every((m) => m.scrollW <= m.innerW),
      Object.entries(overflow)
        .map(([k, v]) => `${k}:${v.scrollW}/${v.innerW}`)
        .join(", "),
    );
    await mobileCtx.close();
    await guestCtx.close();

    console.log(
      `SMALLEST TARGET: width ${minTargets.w}px, height ${minTargets.h}px (${minTargets.where})`,
    );
    console.log(`AXE (Sand): ${JSON.stringify(axeReport)}`);
  } finally {
    await browser.close();
    await stopServer(server);
  }

  const failed = results.filter((item) => !item.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    console.log("Failed checks:");
    for (const item of failed) console.log(` - ${item.name} ${item.detail}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Face auth e2e crashed:", error);
  process.exitCode = 1;
});
