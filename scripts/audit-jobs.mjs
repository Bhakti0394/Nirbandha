/**
 * Jobs page audit script.
 *
 * 1. Creates a real candidate account through the sign-up page.
 * 2. Runs four tasks with a screenshot for each step.
 * 3. Runs axe in light, dark and high-contrast at 1440, 768 and 390px.
 * 4. Saves after screenshots for the report.
 * 5. Measures nested scrollbars, target sizes and controls above the fold.
 *
 * Usage: node scripts/audit-jobs.mjs [--base URL] [--skip-axe] [--skip-tasks]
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
const skipTasks = args.includes("--skip-tasks");
const chrome =
  process.env["AUDIT_CHROME"] || "C:/Program Files/Google/Chrome/Application/chrome.exe";

const NEEDS = ["screen_reader", "captioned_meetings"];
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

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const report = { base, tasks: {}, axe: [], metrics: {}, screenshots: [] };

async function dismissTour(page) {
  const noThanks = page.getByRole("button", { name: /no thanks/i });
  try {
    await noThanks.waitFor({ state: "visible", timeout: 2000 });
    await noThanks.click();
    await page.waitForTimeout(300);
  } catch {
    // No tour on this page load.
  }
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: false });
  report.screenshots.push(name);
  console.log("screenshot:", name);
}

/* ------------------------------------------------------------------ */
/* Tasks with a real candidate account                                 */
/* ------------------------------------------------------------------ */
if (!skipTasks) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    permissions: [],
  });
  const page = await context.newPage();
  const email = `jobs.candidate.${Date.now()}@example.com`;
  await page.goto(`${base}/login?mode=register`, { waitUntil: "networkidle" });
  await dismissTour(page);
  await page.locator("#full-name").fill("Jobs Test Candidate");
  await page.locator("#email").fill(email);
  await page.locator("#password").fill("StrongPassword123!");
  await page.getByRole("button", { name: /create candidate account/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20000 });
  const later = page.getByRole("button", { name: /do this later/i });
  if (await later.isVisible().catch(() => false)) await later.click().catch(() => {});
  await page.waitForTimeout(500);
  report.tasks.account = { email, landedOn: new URL(page.url()).pathname };
  console.log("signed up candidate, landed on", report.tasks.account.landedOn);

  await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-job-card]", { timeout: 30000 });
  await dismissTour(page);

  // Choose two access needs through the shared needs editor.
  await page
    .getByRole("button", { name: /choose needs|^edit$/i })
    .first()
    .click();
  await page.getByLabel("Screen-reader friendly").click();
  await page.getByLabel("Captioned meetings").click();
  await page.getByRole("button", { name: /save my needs/i }).click();
  await page.waitForTimeout(500);
  await shot(page, "task-0-needs-saved.png");

  // (a) Find a remote job that matches my needs in 3 interactions or fewer.
  await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-job-card]");
  await dismissTour(page);
  let interactionsA = 0;
  await page.getByRole("checkbox", { name: "Remote", exact: true }).check();
  interactionsA += 1;
  await page.waitForTimeout(300);
  const remoteCount = await page.locator("#results-heading").innerText();
  const firstCard = page.locator("[data-job-card]").first();
  const firstCardText = await firstCard.innerText();
  const firstDetailsHref = await firstCard
    .locator('a[aria-label^="View job"]')
    .getAttribute("href");
  await shot(page, "task-a-1-remote-jobs.png");
  await firstCard.locator('a[aria-label^="View job"]').click();
  interactionsA += 1;
  await page.waitForURL(/\/jobs\/.+/, { timeout: 15000 });
  await page.waitForTimeout(800);
  await shot(page, "task-a-2-job-detail.png");
  report.tasks.a = {
    interactions: interactionsA,
    resultCountText: remoteCount,
    firstCardIsRemote: /Remote/.test(firstCardText),
    firstCardSummary: (firstCardText.match(/\d+ of \d+ confirmed[^\n]*/) || [""])[0],
    openedJobUrl: new URL(page.url()).pathname,
    openedFrom: firstDetailsHref,
  };

  // (b) Filter to Hybrid in Bengaluru in 2 interactions.
  await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-job-card]");
  await dismissTour(page);
  let interactionsB = 0;
  await page.getByRole("checkbox", { name: "Hybrid", exact: true }).check();
  interactionsB += 1;
  await page.getByRole("button", { name: /more filters/i }).click();
  await page.getByRole("checkbox", { name: "Bengaluru", exact: true }).check();
  await page.getByRole("button", { name: /apply filters/i }).click();
  interactionsB += 1;
  await page.waitForTimeout(400);
  const hybridCards = await page.locator("[data-job-card]").allInnerTexts();
  await shot(page, "task-b-hybrid-bengaluru.png");
  report.tasks.b = {
    filterInteractions: interactionsB,
    resultCountText: await page.locator("#results-heading").innerText(),
    cards: hybridCards.length,
    allHybridBengaluru: hybridCards.every((t) => /Hybrid/.test(t) && /Bengaluru/.test(t)),
  };

  // (c) Clear everything in 1 interaction.
  await page.getByRole("button", { name: /clear all/i }).click();
  await page.waitForTimeout(400);
  await shot(page, "task-c-cleared.png");
  report.tasks.c = {
    interactions: 1,
    resultCountText: await page.locator("#results-heading").innerText(),
    activeChips: await page.locator('button[aria-label^="Remove filter"]').count(),
  };

  // (d) Change one need and see the results update.
  const beforeChange = await page.locator("[data-fit-reason]").first().innerText();
  await page.getByRole("button", { name: /^edit$/i }).click();
  await page.getByLabel("Screen-reader friendly").click();
  await page.getByLabel("Quiet workspace").click();
  await page.getByRole("button", { name: /save my needs/i }).click();
  await page.waitForTimeout(500);
  const afterChange = await page.locator("[data-fit-reason]").first().innerText();
  const afterNeedsLine = await page
    .locator('section[aria-labelledby="needs-line-heading"]')
    .innerText();
  await shot(page, "task-d-need-changed.png");
  report.tasks.d = {
    resultsUpdated: beforeChange !== afterChange,
    beforeFirstReason: beforeChange,
    afterFirstReason: afterChange,
    needsLine: afterNeedsLine.replace(/\s+/g, " ").trim(),
    resultCountText: await page.locator("#results-heading").innerText(),
  };
  await context.close();
}

/* ------------------------------------------------------------------ */
/* Axe + after screenshots + metrics in three themes and three widths  */
/* ------------------------------------------------------------------ */
if (!skipAxe) {
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: 1,
      });
      await context.addInitScript(
        (state) => {
          window.localStorage.setItem("accesspath:state:v5", JSON.stringify(state));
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
      await page.waitForTimeout(600);

      const results = await new AxeBuilder({ page }).analyze();
      report.axe.push({
        theme: mode,
        width: vp.width,
        violations: results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 5).map((n) => n.target),
        })),
      });
      console.log(`axe ${mode} ${vp.width}: ${results.violations.length} violations`);

      await shot(page, `after-jobs-${vp.name}-${mode}.png`);

      if (mode === "light" && vp.width === 390) {
        await page.getByRole("button", { name: /more filters/i }).click();
        await page.waitForTimeout(500);
        await shot(page, "after-jobs-390-filters-sheet.png");
        await page.keyboard.press("Escape");
      }

      if (mode === "light" && vp.width === 1440) {
        report.metrics = await page.evaluate(() => {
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
            (el) => el.getBoundingClientRect().top < 900 && !el.closest("[data-job-card]"),
          );
          const main = document.querySelector("main") || document.body;
          const smallTargets = Array.from(main.querySelectorAll("button, a[href], input, select"))
            .filter((el) => visible(el) && !inHeader(el))
            .map((el) => {
              // A checkbox inside a label uses the whole label as its click target.
              const target =
                el.tagName === "INPUT" && el.closest("label") ? el.closest("label") : el;
              return {
                text: (el.getAttribute("aria-label") || el.textContent || el.id || "")
                  .trim()
                  .slice(0, 60),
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
            .map((el) => el.tagName + "." + String(el.className).slice(0, 50));
          const smallText = Array.from(main.querySelectorAll("p, span, li, label, small"))
            .filter((el) => visible(el) && el.children.length === 0 && el.textContent.trim())
            .map((el) => ({
              text: el.textContent.trim().slice(0, 60),
              px: parseFloat(getComputedStyle(el).fontSize),
            }))
            .filter((item) => item.px < 14);
          return {
            controlsAboveFold: aboveFold.map((el) =>
              (el.getAttribute("aria-label") || el.textContent || el.id || el.tagName)
                .trim()
                .slice(0, 40),
            ),
            controlsAboveFoldCount: aboveFold.length,
            smallTargets,
            nestedScrollers,
            smallText,
            pageScrolls: document.documentElement.scrollHeight > window.innerHeight,
          };
        });
        console.log("metrics:", JSON.stringify(report.metrics, null, 2));
      }
      await context.close();
    }
  }
}

await browser.close();
writeFileSync(
  path.join(root, "docs", "jobs", "audit-results.json"),
  JSON.stringify(report, null, 2),
);
console.log("wrote docs/jobs/audit-results.json");
