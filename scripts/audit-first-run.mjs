/**
 * First-run and Jobs page audit for a brand-new user.
 *
 * Usage: node scripts/audit-first-run.mjs [--base URL] [--skip-axe] [--skip-flows]
 * Writes docs/jobs/first-run-results.json and screenshots in docs/jobs/screenshots.
 */
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "jobs", "screenshots");
mkdirSync(outDir, { recursive: true });

const args = process.argv.slice(2);
const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "http://127.0.0.1:8080";
const skipAxe = args.includes("--skip-axe");
const skipFlows = args.includes("--skip-flows");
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
const NEEDS = ["screen_reader", "captioned_meetings"];

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const report = { base, flows: {}, tasks: {}, axe: [], metrics: {}, screenshots: [] };

async function shot(page, name, fullPage = false) {
  await page.screenshot({ path: path.join(outDir, name), fullPage });
  report.screenshots.push(name);
  console.log("screenshot:", name);
}

async function dismissTour(page) {
  const noThanks = page.getByRole("button", { name: /no thanks/i });
  try {
    await noThanks.waitFor({ state: "visible", timeout: 1500 });
    await noThanks.click();
    await page.waitForTimeout(200);
  } catch {
    // No tour prompt this time.
  }
}

async function firstCardMetrics(page) {
  return page.evaluate(() => {
    const card = document.querySelector("[data-job-card]");
    if (!card) return null;
    const r = card.getBoundingClientRect();
    const vh = window.innerHeight;
    return {
      top: Math.round(r.top),
      bottom: Math.round(r.bottom),
      height: Math.round(r.height),
      viewportHeight: vh,
      fullyVisible: r.top >= 0 && r.bottom <= vh,
    };
  });
}

async function pageMetrics(page) {
  return page.evaluate(() => {
    const inHeader = (el) => Boolean(el.closest("header, nav"));
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        r.width > 0 &&
        r.height > 0 &&
        s.visibility !== "hidden" &&
        s.display !== "none" &&
        !el.closest(".sr-only")
      );
    };
    const controls = Array.from(
      document.querySelectorAll("button, a[href], input, select, textarea"),
    ).filter((el) => visible(el) && !inHeader(el));
    const aboveFold = controls.filter(
      (el) => el.getBoundingClientRect().top < window.innerHeight && !el.closest("[data-job-card]"),
    );
    const main = document.querySelector("main") || document.body;
    const smallTargets = Array.from(main.querySelectorAll("button, a[href], input, select"))
      .filter((el) => visible(el) && !inHeader(el))
      .map((el) => {
        const target = el.tagName === "INPUT" && el.closest("label") ? el.closest("label") : el;
        return {
          text: (el.getAttribute("aria-label") || el.textContent || el.id || "")
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 50),
          height: Math.round(target.getBoundingClientRect().height),
        };
      })
      .filter((item) => item.height < 48 && item.height > 0);
    const nestedScrollers = Array.from(main.querySelectorAll("*"))
      .filter((el) => visible(el))
      .filter((el) => {
        const s = getComputedStyle(el);
        const scrolls = ["auto", "scroll"].includes(s.overflowY);
        return scrolls && el.scrollHeight > el.clientHeight + 1;
      })
      .map((el) => el.tagName + "." + String(el.className).slice(0, 40));
    const smallText = Array.from(main.querySelectorAll("p, span, li, label, small, a, button"))
      .filter((el) => visible(el) && el.children.length === 0 && el.textContent.trim())
      .map((el) => ({
        text: el.textContent.trim().slice(0, 40),
        px: parseFloat(getComputedStyle(el).fontSize),
      }))
      .filter((item) => item.px < 14);

    // Contrast for every visible text leaf, against its effective background.
    const parse = (c) => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[,\s/]+/).map(Number);
      return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (fg, bg) => ({
      r: fg.r * fg.a + bg.r * (1 - fg.a),
      g: fg.g * fg.a + bg.g * (1 - fg.a),
      b: fg.b * fg.a + bg.b * (1 - fg.a),
      a: 1,
    });
    const bgFor = (el) => {
      let node = el;
      let out = { r: 255, g: 255, b: 255, a: 1 };
      const stack = [];
      while (node && node.nodeType === 1) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a > 0) stack.push(c);
        node = node.parentElement;
      }
      for (let i = stack.length - 1; i >= 0; i--) out = blend(stack[i], out);
      return out;
    };
    const contrastPairs = [];
    const leaves = Array.from(
      main.querySelectorAll("p, span, a, button, h1, h2, h3, label, li, strong, small"),
    ).filter((el) => visible(el) && el.children.length === 0 && el.textContent.trim());
    for (const el of leaves) {
      const fg = parse(getComputedStyle(el).color);
      if (!fg) continue;
      const bg = bgFor(el);
      const fgB = blend(fg, bg);
      const L1 = lum(fgB) + 0.05;
      const L2 = lum(bg) + 0.05;
      const ratio = Math.round((Math.max(L1, L2) / Math.min(L1, L2)) * 100) / 100;
      const px = parseFloat(getComputedStyle(el).fontSize);
      const weight = parseInt(getComputedStyle(el).fontWeight, 10) || 400;
      const large = px >= 24 || (px >= 18.66 && weight >= 700);
      const min = large ? 3 : 4.5;
      if (ratio < min) {
        contrastPairs.push({
          text: el.textContent.trim().slice(0, 40),
          ratio,
          min,
          px,
          color: getComputedStyle(el).color,
        });
      }
    }
    return {
      controlsAboveFoldCount: aboveFold.length,
      controlsAboveFold: aboveFold.map((el) =>
        (el.getAttribute("aria-label") || el.textContent || el.id || el.tagName)
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 36),
      ),
      smallTargets,
      nestedScrollers,
      smallText,
      contrastFailures: contrastPairs.slice(0, 20),
      contrastChecked: leaves.length,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
}

async function signUp(page, name) {
  const email = `firstrun.${Date.now()}.${Math.floor(Math.random() * 1000)}@example.com`;
  await page.goto(`${base}/login?mode=register`, { waitUntil: "networkidle" });
  await dismissTour(page);
  await page.locator("#full-name").fill(name);
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("StrongPassword123!");
  await page.getByRole("button", { name: /create candidate account/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20000 });
  const later = page.getByRole("button", { name: /do this later/i });
  if (await later.isVisible().catch(() => false)) await later.click().catch(() => {});
  await page.waitForTimeout(400);
  return { email, landedOn: new URL(page.url()).pathname };
}

if (!skipFlows) {
  /* Signed-out first visit */
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const t0 = Date.now();
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await shot(page, "first-run-01-home-signed-out.png");
  let clicks = 0;
  await page
    .getByRole("link", { name: /find accessible jobs/i })
    .first()
    .click();
  clicks += 1;
  await page.waitForURL(/\/jobs/);
  await page.waitForSelector("[data-job-card]", { timeout: 30000 });
  await dismissTour(page);
  await page.waitForTimeout(400);
  const noNeedsHeading = await page.locator("#results-heading").innerText();
  const calloutVisible = await page
    .getByText(/tell us what helps you work, 30 seconds/i)
    .first()
    .isVisible();
  await shot(page, "first-run-02-jobs-no-needs.png");
  // Pick two needs through the shared editor.
  await page.getByRole("button", { name: /choose my needs/i }).click();
  clicks += 1;
  await page.getByLabel("Screen-reader friendly").click();
  await page.getByLabel("Captioned meetings").click();
  await page.getByRole("button", { name: /save my needs/i }).click();
  clicks += 1;
  await page.waitForTimeout(700);
  const coach1 = await page
    .locator('[data-coach-mark="strip"]')
    .isVisible()
    .catch(() => false);
  await shot(page, "first-run-03-jobs-needs-saved-coach.png");
  if (coach1) await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  // Dismiss the second coach mark if it shows.
  const coach2 = await page
    .locator('[data-coach-mark="ask"]')
    .isVisible()
    .catch(() => false);
  if (coach2) await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForSelector("[data-job-card]");
  await page.waitForTimeout(1200);
  const coachAfterReload = await page.locator("[data-coach-mark]").count();
  const jobsHeading = await page.locator("#results-heading").innerText();
  report.flows = {
    signedOut: {
      clicksToMatchedList: clicks,
      secondsToMatchedList: Math.round((Date.now() - t0) / 1000),
      noNeedsHeading,
      calloutVisible,
      coachStripShown: coach1,
      coachAskShown: coach2,
      coachAfterReload,
      jobsHeading,
    },
  };
  console.log("signed-out flow:", JSON.stringify(report.flows.signedOut));

  // Tasks from the matched list.
  const firstCard = page.locator("[data-job-card]").first();
  const firstText = await firstCard.innerText();
  report.tasks.matchedList = {
    firstCardHasBestMatch: /best match/i.test(firstText),
    firstCardSummary: (firstText.match(/\d+ of \d+ confirmed[^\n]*/) || [""])[0],
  };
  // Hybrid in Bengaluru: Hybrid chip, More filters, Bengaluru, Apply.
  await page.getByText("Hybrid", { exact: true }).first().click();
  let filterActions = 1;
  await page.getByRole("button", { name: /more filters/i }).click();
  filterActions += 1;
  await page.getByRole("checkbox", { name: "Bengaluru", exact: true }).check();
  filterActions += 1;
  await page.getByRole("button", { name: /apply filters/i }).click();
  filterActions += 1;
  await page.waitForTimeout(400);
  const hybridBengaluru = await page.locator("#results-heading").innerText();
  await shot(page, "first-run-04-hybrid-bengaluru.png");
  // Clear all in one click.
  await page.getByRole("button", { name: /clear all/i }).click();
  await page.waitForTimeout(400);
  const cleared = await page.locator("#results-heading").innerText();
  report.tasks.filters = {
    hybridBengaluru: { filterActions, resultText: hybridBengaluru },
    clearAllClicks: 1,
    clearedText: cleared,
  };
  // Remote job in 3 interactions or fewer from the home page.
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageA = await ctxA.newPage();
  await pageA.goto(`${base}/`, { waitUntil: "networkidle" });
  let remoteClicks = 0;
  await pageA
    .getByRole("link", { name: /find accessible jobs/i })
    .first()
    .click();
  remoteClicks += 1;
  await pageA.waitForSelector("[data-job-card]");
  await dismissTour(pageA);
  await pageA.getByText("Remote", { exact: true }).first().click();
  remoteClicks += 1;
  await pageA.waitForTimeout(400);
  const remoteFirst = await pageA.locator("[data-job-card]").first().innerText();
  await pageA.locator('[data-job-card] a[aria-label^="View job"]').first().click();
  remoteClicks += 1;
  await pageA.waitForURL(/\/jobs\/.+/, { timeout: 15000 });
  await pageA.waitForTimeout(700);
  report.tasks.remote = {
    interactions: remoteClicks,
    firstCardIsRemote: /Remote/.test(remoteFirst),
    openedUrl: new URL(pageA.url()).pathname,
  };
  await shot(pageA, "first-run-05-remote-job-detail.png");
  await ctxA.close();
  await ctx.close();

  /* New account: welcome flow with choices */
  const ctxW = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageW = await ctxW.newPage();
  const tw = Date.now();
  const account = await signUp(pageW, "First Run Candidate");
  await shot(pageW, "first-run-06-welcome-step-1.png");
  let welcomeClicks = 0;
  await pageW.getByLabel(/Screen-reader friendly/i).click();
  await pageW.getByLabel(/Captioned meetings/i).click();
  await pageW.getByRole("button", { name: /^next$/i }).click();
  welcomeClicks += 1;
  await pageW.waitForTimeout(400);
  await shot(pageW, "first-run-07-welcome-step-2.png");
  await pageW.locator("#welcome-role").fill("Data analyst");
  await pageW.locator("#welcome-city").fill("Bengaluru");
  await pageW.getByLabel("Remote", { exact: true }).check();
  await pageW.getByRole("button", { name: /^next$/i }).click();
  welcomeClicks += 1;
  await pageW.waitForTimeout(400);
  await shot(pageW, "first-run-08-welcome-step-3.png");
  await pageW.getByRole("button", { name: /mouse or keyboard/i }).click();
  await pageW.getByRole("button", { name: /show my matched jobs/i }).click();
  welcomeClicks += 1;
  await pageW.waitForSelector("[data-job-card]", { timeout: 30000 });
  await pageW.waitForTimeout(900);
  await dismissTour(pageW);
  const welcomeHeading = await pageW.locator("#results-heading").innerText();
  await shot(pageW, "first-run-09-jobs-matched.png");
  const welcomeFinal = {
    ...account,
    interactionsAfterSignUp: welcomeClicks,
    secondsSignUpToMatched: Math.round((Date.now() - tw) / 1000),
    matchedHeading: welcomeHeading,
    coachShownBeforeDismiss: await pageW.locator("[data-coach-mark]").count(),
  };
  // Dismiss each coach mark with Escape, then reload: none may come back.
  for (let i = 0; i < 2; i++) {
    if (await pageW.locator("[data-coach-mark]").count()) {
      await pageW.keyboard.press("Escape");
      await pageW.waitForTimeout(350);
    }
  }
  await pageW.reload({ waitUntil: "networkidle" });
  await pageW.waitForSelector("[data-job-card]");
  await pageW.waitForTimeout(1400);
  welcomeFinal.coachAfterReload = await pageW.locator("[data-coach-mark]").count();
  // Open a job that has an unknown need, then read the Passport.
  const cards = pageW.locator("[data-job-card]");
  const cardCount = Math.min(await cards.count(), 10);
  let openedUnknown = false;
  for (let i = 0; i < cardCount; i++) {
    const text = await cards.nth(i).innerText();
    if (/unknown/i.test(text)) {
      await cards.nth(i).locator('a[aria-label^="View job"]').click();
      openedUnknown = true;
      break;
    }
  }
  if (!openedUnknown) await cards.first().locator('a[aria-label^="View job"]').click();
  await pageW.waitForURL(/\/jobs\/.+/, { timeout: 15000 });
  await pageW.waitForTimeout(900);
  welcomeFinal.openedJobWithUnknownNeed = openedUnknown;
  await shot(pageW, "first-run-10-job-passport.png");
  welcomeFinal.passportVisible = await pageW
    .getByText(/accessibility passport/i)
    .first()
    .isVisible()
    .catch(() => false);
  // Ask the employer about an unknown need.
  const primaryAsk = pageW.getByRole("button", { name: /ask the employer/i }).first();
  if (await primaryAsk.isVisible().catch(() => false)) {
    await primaryAsk.click();
    await pageW.waitForTimeout(500);
  } else {
    const firstUnknown = pageW.getByRole("button", { name: /unknown/i }).first();
    if (await firstUnknown.isVisible().catch(() => false)) {
      await firstUnknown.click();
      await pageW.waitForTimeout(400);
    }
  }
  const askBtn = pageW.getByRole("button", { name: /ask this employer/i }).first();
  if (await askBtn.isVisible().catch(() => false)) {
    await askBtn.click();
    await pageW.waitForTimeout(900);
    welcomeFinal.askedEmployer = await pageW
      .getByText(/question sent|already asked/i)
      .first()
      .isVisible()
      .catch(() => false);
    await shot(pageW, "first-run-11-ask-employer.png");
  } else {
    const sampleNotice = await pageW
      .getByText(/demo listing has no employer account/i)
      .first()
      .isVisible()
      .catch(() => false);
    welcomeFinal.askedEmployer = sampleNotice
      ? "not available: sample listing has no employer account"
      : "no unknown need button on this job";
    welcomeFinal.unknownNeedShown = await pageW
      .getByText(/unknown/i)
      .first()
      .isVisible()
      .catch(() => false);
  }
  report.flows.welcome = welcomeFinal;
  console.log("welcome flow:", JSON.stringify(welcomeFinal));
  await ctxW.close();

  /* New account: skip every optional screen */
  const ctxS = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pageS = await ctxS.newPage();
  const skipAccount = await signUp(pageS, "Skip All Candidate");
  await pageS.getByRole("button", { name: /^skip$/i }).click();
  await pageS.waitForSelector("[data-job-card]", { timeout: 30000 });
  await pageS.waitForTimeout(800);
  await dismissTour(pageS);
  await shot(pageS, "first-run-12-skip-all-jobs.png");
  report.flows.skipAll = {
    ...skipAccount,
    landedAfterSkip: new URL(pageS.url()).pathname,
    heading: await pageS.locator("#results-heading").innerText(),
    cards: await pageS.locator("[data-job-card]").count(),
  };
  console.log("skip-all flow:", JSON.stringify(report.flows.skipAll));
  await ctxS.close();
}

/* Axe, themes and widths, with needs saved */
if (!skipAxe) {
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
      });
      await context.addInitScript(
        (state) => {
          window.localStorage.setItem("accesspath:state:v5", JSON.stringify(state));
          // Dismiss coach marks so only the page itself is audited.
          window.localStorage.setItem("nirbandha:coach-strip-v1", "1");
          window.localStorage.setItem("nirbandha:coach-ask-v1", "1");
        },
        {
          ...MODES[mode],
          fontSize: "medium",
          motion: "reduced",
          profile: { accessibilityPreferences: NEEDS },
        },
      );
      const page = await context.newPage();
      await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
      await page.waitForSelector("[data-job-card]", { timeout: 30000 });
      await dismissTour(page);
      await page.waitForTimeout(500);
      const results = await new AxeBuilder({ page }).analyze();
      report.axe.push({
        theme: mode,
        width: vp.width,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 4).map((n) => n.target),
        })),
      });
      console.log(`axe ${mode} ${vp.width}: ${results.violations.length} violations`);
      await shot(page, `after-jobs-v2-${vp.name}-${mode}.png`);
      const fold = await firstCardMetrics(page);
      if (mode === "light") {
        const m = await pageMetrics(page);
        report.metrics[vp.name] = { fold, ...m };
        console.log(
          `metrics ${vp.name}:`,
          JSON.stringify({
            fold,
            overflow: m.horizontalOverflow,
            smallTargets: m.smallTargets.length,
            nested: m.nestedScrollers.length,
            smallText: m.smallText.length,
            contrastFailures: m.contrastFailures.length,
            controlsAboveFold: m.controlsAboveFoldCount,
          }),
        );
      }
      await context.close();
    }
  }
}

await browser.close();
writeFileSync(
  path.join(root, "docs", "jobs", "first-run-results.json"),
  JSON.stringify(report, null, 2),
);
console.log("wrote docs/jobs/first-run-results.json");
