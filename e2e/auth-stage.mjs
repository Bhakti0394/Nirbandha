/**
 * Playwright verification for the rebuilt sign-in / sign-up stage.
 *
 * Run: node e2e/auth-stage.mjs
 */
import { mkdir } from "node:fs/promises";
import {
  BASE_URL,
  CREDENTIALS,
  axeViolations,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";

const SIZES = [
  { label: "1536x730", width: 1536, height: 730 },
  { label: "1366x650", width: 1366, height: 650 },
];

const EXTRA = [
  { label: "1920x915", width: 1920, height: 915 },
  { label: "1440x900", width: 1440, height: 900 },
];

const SCREEN_DIR = "docs/audit/auth";
const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function overlaps(a, b) {
  if (!a || !b) return false;
  return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

async function measure(page) {
  return page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    };
    const controls = [];
    for (const el of document.querySelectorAll(
      '.auth-stage-page a[href], .auth-stage-page button, .auth-stage-page input',
    )) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.display === "none" || cs.visibility === "hidden") continue;
      const inside =
        r.top >= -0.5 && r.bottom <= window.innerHeight + 0.5 && r.left >= -0.5 && r.right <= window.innerWidth + 0.5;
      if (!inside) {
        controls.push({
          label: (el.textContent || el.getAttribute("aria-label") || el.id || el.tagName)
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 34),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
        });
      }
    }
    const arch = document.querySelector(".auth-doorway");
    return {
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      arch: rect(".auth-doorway"),
      hero: rect(".auth-stage-hero"),
      orbs: rect(".auth-orbs"),
      top: rect(".auth-stage-top"),
      archScroll: arch ? { client: arch.clientHeight, scroll: arch.scrollHeight } : null,
      outside: controls,
      heading: document.querySelector("#auth-heading")?.textContent?.trim(),
      orbsVisible: Boolean(rect(".auth-orbs")),
      chips: document.querySelectorAll(".auth-passport-chip").length,
      tiles: document.querySelectorAll(".auth-tile").length,
      stageHasDark: getComputedStyle(document.querySelector(".auth-stage-page")).backgroundColor,
    };
  });
}

async function prepare(context) {
  await context.addInitScript(() => {
    try {
      localStorage.setItem("nirbandha:guide-seen-v1", "1");
      localStorage.setItem(
        "accesspath:state:v5",
        JSON.stringify({ theme: "light", highContrast: false, fontSize: "medium" }),
      );
    } catch {
      // ignore
    }
  });
}

const STATES = [
  {
    id: "signin-face",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login`);
      await page.waitForSelector(".face-scan-btn");
    },
  },
  {
    id: "signin-email",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login`);
      await page.getByRole("button", { name: "Use email" }).click();
      await page.waitForSelector("#email");
    },
  },
  {
    id: "signin-error",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login`);
      await page.getByRole("button", { name: "Use email" }).click();
      await page.fill("#email", CREDENTIALS.candidate.email);
      await page.fill("#password", "WrongPassword999!");
      await page.locator('button[type="submit"]').click();
      await page.waitForSelector("#auth-error", { timeout: 10_000 });
    },
  },
  {
    id: "signup-face",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
      await page.waitForSelector(".face-scan-btn");
      await page.waitForSelector("#face-name");
    },
  },
  {
    id: "signup-email",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
      await page.getByRole("button", { name: "Use email" }).click();
      await page.waitForSelector("#full-name");
    },
  },
  {
    id: "signup-employer",
    async open(page) {
      await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
      await page.getByRole("button", { name: "Use email" }).click();
      await page.getByRole("button", { name: "I'm hiring" }).click();
      await page.waitForSelector("#company-name");
    },
  },
  {
    id: "signin-camera-denied",
    async open(page, context) {
      await context.addInitScript(() => {
        if (navigator.mediaDevices) {
          navigator.mediaDevices.getUserMedia = () =>
            Promise.reject(Object.assign(new Error("Permission denied"), { name: "NotAllowedError" }));
        }
      });
      await gotoReady(page, `${BASE_URL}/login`);
      await page.locator(".face-scan-btn").click();
      await page.waitForFunction(
        () => (document.querySelector(".face-status")?.textContent || "").trim().length > 0,
        undefined,
        { timeout: 10_000 },
      );
    },
  },
];

async function main() {
  const dbPath = freshDbPath("auth-stage");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  const table = {};

  try {
    await mkdir(SCREEN_DIR, { recursive: true });

    for (const vp of [...SIZES, ...EXTRA]) {
      for (const state of STATES) {
        const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        await prepare(ctx);
        const page = await ctx.newPage();
        await state.open(page, ctx);
        await waitForHydration(page);
        await page.waitForTimeout(900);
        const m = await measure(page);
        table[`${state.id} ${vp.label}`] = m;

        if (vp.width === 390 || vp.width === 1440 || vp.width === 1536 || vp.width === 1366) {
          await page.screenshot({
            path: `${SCREEN_DIR}/${state.id}-${vp.label}.png`,
            fullPage: false,
          });
        }

        if (SIZES.some((s) => s.label === vp.label)) {
          check(
            `${state.id} ${vp.label}: no page scroll`,
            m.scrollHeight <= m.innerHeight,
            `scrollH=${m.scrollHeight} innerH=${m.innerHeight}`,
          );
          check(
            `${state.id} ${vp.label}: no horizontal scroll`,
            m.scrollWidth <= m.innerWidth,
            `scrollW=${m.scrollWidth} innerW=${m.innerWidth}`,
          );
          check(
            `${state.id} ${vp.label}: doorway panel does not scroll`,
            Boolean(m.archScroll) && m.archScroll.scroll <= m.archScroll.client + 1,
            `arch ${m.archScroll?.scroll}/${m.archScroll?.client}`,
          );
          check(
            `${state.id} ${vp.label}: every control is inside the viewport`,
            m.outside.length === 0,
            m.outside.map((c) => `${c.label}[${c.top}-${c.bottom}]`).join("; "),
          );
          const clashes = [];
          if (overlaps(m.hero, m.arch)) clashes.push("hero/arch");
          if (overlaps(m.orbs, m.arch)) clashes.push("orbs/arch");
          if (overlaps(m.hero, m.orbs)) clashes.push("hero/orbs");
          if (overlaps(m.top, m.arch)) clashes.push("top/arch");
          if (overlaps(m.top, m.hero)) clashes.push("top/hero");
          if (overlaps(m.top, m.orbs)) clashes.push("top/orbs");
          check(`${state.id} ${vp.label}: no overlapping panels`, clashes.length === 0, clashes.join(", "));
          if (m.arch) {
            const archInside = m.arch.top >= -1 && m.arch.bottom <= m.innerHeight + 1;
            check(
              `${state.id} ${vp.label}: the arch is fully visible`,
              archInside,
              `arch ${Math.round(m.arch.top)}-${Math.round(m.arch.bottom)}`,
            );
          }
        }
        await ctx.close();
      }
    }

    // Design facts at the main size.
    const ctx = await browser.newContext({ viewport: { width: 1536, height: 730 } });
    await prepare(ctx);
    const page = await ctx.newPage();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    const design = await page.evaluate(() => {
      const hasHeader = document.querySelector("[data-site-header]");
      return {
        headerHidden: hasHeader ? getComputedStyle(hasHeader).display === "none" : true,
        heading: document.querySelector("#auth-heading")?.textContent?.trim(),
        methodTabs: Array.from(document.querySelectorAll(".auth-method-btn")).map((b) => ({
          text: b.textContent?.trim(),
          pressed: b.getAttribute("aria-pressed"),
        })),
        orbs: Array.from(document.querySelectorAll(".auth-orb-text b")).map((b) => b.textContent),
        orbButtons: document.querySelectorAll(".auth-orbs button, .auth-orbs a").length,
        chips: Array.from(document.querySelectorAll(".auth-passport-chip")).map((c) =>
          c.textContent?.replace(/\s+/g, " ").trim(),
        ),
        tiles: document.querySelectorAll(".auth-tile").length,
        privacy: document.body.innerText.includes("Your face stays on this device."),
        caption: document.querySelector(".auth-stage-caption")?.textContent?.replace(/\s+/g, " ").trim(),
        topButtons: Array.from(document.querySelectorAll(".auth-stage-actions button, .auth-stage-actions a")).map(
          (b) => b.textContent?.replace(/\s+/g, " ").trim(),
        ),
      };
    });
    check("no separate site header on the stage", design.headerHidden);
    check("sign in uses the heading Welcome back.", design.heading === "Welcome back.", design.heading);
    check(
      "Use my face / Use email switch, face first",
      design.methodTabs[0]?.text === "Use my face" &&
        design.methodTabs[0]?.pressed === "true" &&
        design.methodTabs[1]?.text === "Use email",
      JSON.stringify(design.methodTabs),
    );
    check(
      "Hand, Eye and Voice are labels and not buttons",
      design.orbs.join(",") === "Hand,Eye,Voice" && design.orbButtons === 0,
      JSON.stringify(design.orbs),
    );
    check(
      "three Passport chips, no feature tiles",
      design.chips.length === 3 && design.tiles === 0,
      `${design.chips.join(" | ")} tiles=${design.tiles}`,
    );
    check("the full face privacy line shows", design.privacy);
    check(
      "top right has Make it work for me, theme and Sign in / Create an account",
      design.topButtons.length === 3 &&
        /Make it work for me/.test(design.topButtons[0]) &&
        /Theme:/.test(design.topButtons[1]) &&
        design.topButtons[2] === "Sign in",
      JSON.stringify(design.topButtons),
    );

    // Sign-up headings per mode.
    await gotoReady(page, `${BASE_URL}/login?mode=register&role=candidate`);
    await page.waitForSelector(".face-scan-btn");
    const faceHeading = await page.locator("#auth-heading").textContent();
    await page.getByRole("button", { name: "Use email" }).click();
    await page.waitForSelector("#full-name");
    const emailHeading = await page.locator("#auth-heading").textContent();
    check(
      "sign up headings are Step inside. and Make it yours.",
      faceHeading?.trim() === "Step inside." && emailHeading?.trim() === "Make it yours.",
      `${faceHeading} / ${emailHeading}`,
    );

    // Theme buttons change the colour theme.
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    const themeBefore = await page.evaluate(() => document.documentElement.className);
    await page.getByRole("button", { name: /^Colour theme:/ }).click();
    await page.waitForTimeout(200);
    const themeAfter = await page.evaluate(() => ({
      cls: document.documentElement.className,
      label: document.querySelectorAll(".auth-stage-small")[1]?.textContent?.trim(),
    }));
    check(
      "the theme button changes the theme",
      themeAfter.cls !== themeBefore && /Theme: Midnight/.test(themeAfter.label || ""),
      `${themeBefore} -> ${themeAfter.cls} / ${themeAfter.label}`,
    );

    // Focus ring on an email input.
    await page.getByRole("button", { name: "Use email" }).click();
    await page.waitForSelector("#email");
    await page.locator("#email").focus();
    const ring = await page.evaluate(() => {
      const box = document.querySelector("#email")?.closest(".auth-input-box");
      const cs = box ? getComputedStyle(box) : null;
      return { outline: cs?.outline, offset: cs?.outlineOffset };
    });
    check(
      "focused input shows a 2px ring with an offset",
      /2px solid/.test(ring.outline || "") && /2px/.test(ring.offset || ""),
      JSON.stringify(ring),
    );

    // Reduced motion: no running stage animations.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(200);
    const motion = await page.evaluate(() => {
      const running = document
        .getAnimations()
        .filter((a) => a.playState === "running" && a.effect?.target?.closest?.(".auth-stage-page"))
        .length;
      const doorway = getComputedStyle(document.querySelector(".auth-doorway")).animationName;
      const chip = getComputedStyle(document.querySelector(".auth-passport-chip")).animationName;
      return { running, doorway, chip };
    });
    check(
      "reduced motion: stage animations are off",
      motion.running === 0 && motion.doorway === "none" && motion.chip === "none",
      JSON.stringify(motion),
    );
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // Mobile 390: form first, no orbs, chips under the form.
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await prepare(mobile);
    const mPage = await mobile.newPage();
    await gotoReady(mPage, `${BASE_URL}/login`);
    await mPage.waitForSelector(".face-scan-btn");
    await mPage.waitForTimeout(600);
    const mobileState = await mPage.evaluate(() => {
      const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
      const arch = rect(".auth-doorway");
      const chips = rect(".auth-stage-chips");
      return {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        orbs: Boolean(rect(".auth-orbs") && rect(".auth-orbs").height),
        archTop: arch?.top,
        chipsTop: chips?.top,
        formFirst: Boolean(arch && chips && arch.bottom <= chips.top + 1),
      };
    });
    await mPage.screenshot({ path: `${SCREEN_DIR}/signin-mobile-390.png`, fullPage: true });
    check(
      "390px: form first, no orbs, chips under the form, no horizontal scroll",
      mobileState.scrollW <= mobileState.innerW &&
        !mobileState.orbs &&
        mobileState.formFirst,
      JSON.stringify(mobileState),
    );
    await mobile.close();

    // Axe at 1536x730 on both pages in three themes.
    const axeCtx = await browser.newContext({ viewport: { width: 1536, height: 730 } });
    await prepare(axeCtx);
    const axePage = await axeCtx.newPage();
    const axeReport = {};
    for (const [label, state] of [
      ["Sand", { theme: "light", highContrast: false }],
      ["Midnight", { theme: "dark", highContrast: false }],
      ["Contrast", { theme: "dark", highContrast: true }],
    ]) {
      await axePage.goto(BASE_URL, { waitUntil: "domcontentloaded" }).catch(() => {});
      await axePage.evaluate((next) => {
        const key = "accesspath:state:v5";
        let current = {};
        try {
          current = JSON.parse(localStorage.getItem(key) || "{}");
        } catch {
          current = {};
        }
        localStorage.setItem(key, JSON.stringify({ ...current, ...next }));
      }, state);
      for (const [name, url, ready] of [
        ["signin", `${BASE_URL}/login`, ".face-scan-btn"],
        ["signup", `${BASE_URL}/login?mode=register&role=candidate`, ".face-scan-btn"],
      ]) {
        await gotoReady(axePage, url);
        await axePage.waitForSelector(ready);
        await axePage.waitForTimeout(900);
        const violations = await axeViolations(axePage);
        axeReport[`${name}-${label}`] = violations.length;
        check(
          `axe 0 violations: ${name} — ${label}`,
          violations.length === 0,
          violations.map((v) => `${v.id}(${v.nodes[0]?.target?.join(" ")})`).join(", "),
        );
      }
    }
    await axeCtx.close();
    await ctx.close();

    console.log("\nVIEWPORT TABLE (page scroll / viewport):");
    for (const [key, m] of Object.entries(table)) {
      if (!SIZES.some((s) => key.endsWith(s.label))) continue;
      console.log(
        `${key}: ${m.scrollHeight}/${m.innerHeight} arch ${m.archScroll?.scroll}/${m.archScroll?.client} outside=${m.outside.length}`,
      );
    }
    console.log(`AXE: ${JSON.stringify(axeReport)}`);
    console.log(`SCREENSHOTS: ${SCREEN_DIR}`);
  } finally {
    await browser.close();
    await stopServer(server);
  }

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    console.log("Failed checks:");
    for (const item of failed) console.log(` - ${item.name} ${item.detail}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Auth stage e2e crashed:", error);
  process.exitCode = 1;
});
