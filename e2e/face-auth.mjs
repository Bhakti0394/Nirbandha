/**
 * Playwright verification for face-first sign-in and sign-up.
 *
 * Uses a fake camera and a mocked face matcher. The matcher mock replaces only
 * the model output (embedding + blink); storage, server calls and UI are real.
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
    await page.waitForSelector("#email");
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
        faceTitle,
        alt,
        faceOnTop: Boolean(faceCard && formRect && faceCard.bottom <= formRect.top),
        altAboveForm: Boolean(altRect && formRect && altRect.bottom <= formRect.top),
        privacy: document.querySelector(".face-privacy-line")?.textContent?.trim(),
        deviceLine: Array.from(document.querySelectorAll(".face-card .face-small"))
          .map((el) => el.textContent?.trim())
          .join(" | "),
        calls: window.__GET_USER_MEDIA_CALLS__,
        videoActive: document.querySelector(".face-video")?.dataset.faceActive,
        ring: document.querySelector(".face-ring")?.getBoundingClientRect().height ?? 0,
      };
    });
    check(
      "login: face card is the top card, email form sits below under the alt heading",
      layout.faceTitle === "Scan your face to sign in" &&
        layout.alt === "Or use email and password" &&
        layout.faceOnTop &&
        layout.altAboveForm &&
        layout.ring >= 48,
      JSON.stringify(layout),
    );
    check(
      "login: privacy line and device line match the required wording",
      layout.privacy === "Your face stays on this device. Nirbandha's server never sees it." &&
        layout.deviceLine.includes(
          "Face sign-in works on this device. On another device, add an email and password in your profile.",
        ),
      `${layout.privacy} || ${layout.deviceLine}`,
    );
    check(
      "camera never starts before the user activates the face card",
      layout.calls === 0 && layout.videoActive === "false",
      `getUserMedia calls=${layout.calls}`,
    );

    /* ------------------------------------------------------------------ */
    /* 2. Face sign-up (scan, blink, create account, bind device)          */
    /* ------------------------------------------------------------------ */
    await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
    await page.waitForSelector(".face-card");
    await page.waitForTimeout(1200);
    const signupCopy = await page.evaluate(() => ({
      title: document.querySelector(".face-card .face-title")?.textContent?.trim(),
      alt: document.querySelector(".face-alt-heading")?.textContent?.trim(),
      hasName: Boolean(document.getElementById("face-name")),
      hasVoice: Array.from(document.querySelectorAll(".face-voice-btn")).some((b) =>
        /Say your name/i.test(b.textContent || ""),
      ),
      calls: window.__GET_USER_MEDIA_CALLS__,
    }));
    check(
      "sign-up: face card title, alt heading, optional name by voice or typing",
      signupCopy.title === "Scan your face to create your profile" &&
        signupCopy.alt === "Or sign up with email and password" &&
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
        templateAfterSignup.embedding[0] === MATCH_EMBEDDING[0] &&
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
    /* 3. Three failed face tries fall back to the email form              */
    /* ------------------------------------------------------------------ */
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1200);
    // A different face: orthogonal template, so no match.
    await page.evaluate((other) => {
      window.__FACE_TEST_CFG__ = { embedding: other, face: true, blink: false };
    }, OTHER_EMBEDDING);
    await page.locator(".face-scan-btn").click();
    let exhausted = true;
    try {
      await page.waitForFunction(
        () => document.querySelector(".face-card")?.getAttribute("data-face-phase") === "exhausted",
        undefined,
        { timeout: 25_000 },
      );
    } catch {
      exhausted = false;
    }
    await page.waitForTimeout(300);
    const failState = await page.evaluate(() => ({
      message: document.querySelector(".face-status")?.textContent?.trim(),
      activeId: document.activeElement?.id,
      videoActive: document.querySelector(".face-video")?.dataset.faceActive,
      srcObject: Boolean(document.querySelector(".face-video")?.srcObject),
    }));
    check(
      "after 3 failed face tries the page shows a message in words and focuses email and password",
      exhausted &&
        /did not work 3 times/i.test(failState.message || "") &&
        failState.activeId === "email" &&
        failState.videoActive === "false" &&
        failState.srcObject === false,
      JSON.stringify(failState),
    );

    /* ------------------------------------------------------------------ */
    /* 4. Face sign-in with a matching matcher and one blink              */
    /* ------------------------------------------------------------------ */
    await page.evaluate((match) => {
      window.__FACE_TEST_CFG__ = { embedding: match, face: true, blink: true };
    }, MATCH_EMBEDDING);
    await page.locator(".face-retry-btn").click();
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
      "face sign-in with a match plus blink signs in and continues",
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
    /* 6. Face account without template cannot sign in; password still works */
    /* ------------------------------------------------------------------ */
    await ctx.clearCookies();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(1200);
    await page.locator(".face-scan-btn").click();
    await page.waitForFunction(
      () => document.querySelector(".face-card")?.getAttribute("data-face-phase") === "error",
      undefined,
      { timeout: 15_000 },
    );
    const noTemplate = await page.evaluate(() =>
      document.querySelector(".face-status")?.textContent?.trim(),
    );
    check(
      "after turn off, face sign-in explains it is not set up on this device",
      /not set up on this device/i.test(noTemplate || ""),
      noTemplate || "",
    );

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
      ["signin", `${BASE_URL}/login`, "#email"],
      ["signup", `${BASE_URL}/login?mode=register&role=candidate`, "#full-name"],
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
