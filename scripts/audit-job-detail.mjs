/**
 * Job detail page audit.
 *
 * Usage:
 *   node scripts/audit-job-detail.mjs --capture docs/audit/job-detail-after
 *   node scripts/audit-job-detail.mjs --verify
 *
 * --capture <dir> writes light, dark and contrast screenshots at 1440, 768 and 390.
 * --verify runs the measurable checks and writes docs/jobs/job-detail-results.json.
 */
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contrastCheck } from "./lib/contrast.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "http://127.0.0.1:8080";
const captureDir = args.includes("--capture") ? args[args.indexOf("--capture") + 1] : "";
const verify = args.includes("--verify");
const chrome =
  process.env["AUDIT_CHROME"] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const JOB_ID = "demo-job-meridian-backend";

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

const outDir = captureDir ? path.join(root, captureDir) : "";
if (outDir) mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const report = { base, jobId: JOB_ID, axe: [], metrics: {}, verify: {}, checks: [] };

function check(name, passed, detail) {
  report.checks.push({ name, passed: Boolean(passed), detail });
  console.log(
    `${passed ? "PASS" : "FAIL"} ${name}${detail !== undefined ? " " + JSON.stringify(detail) : ""}`,
  );
}

async function newContext(mode, vp, needs = NEEDS, opts = {}) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    reducedMotion: opts.reducedMotion ?? "no-preference",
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
      motion: opts.reducedMotion === "reduce" ? "reduced" : "full",
      profile: { accessibilityPreferences: needs },
    },
  );
  return context;
}

async function dismissTour(page) {
  let misses = 0;
  for (let i = 0; i < 14 && misses < 5; i += 1) {
    const close = page.getByRole("button", { name: /no thanks|close the guide/i });
    try {
      if (await close.first().isVisible()) {
        await close.first().click();
        await page.waitForTimeout(250);
        misses = 0;
        continue;
      }
    } catch {
      // No tour prompt.
    }
    misses += 1;
    await page.waitForTimeout(250);
  }
}

async function openJob(page) {
  await page.goto(`${base}/jobs/${JOB_ID}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-job-detail]", { timeout: 30000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await dismissTour(page);
  await page.waitForTimeout(400);
}

async function baseMetrics(page) {
  return page.evaluate(() => {
    const vis = (el) => {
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
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        right: Math.round(r.right),
        width: Math.round(r.width),
        height: Math.round(r.height),
      };
    };
    const header = document.querySelector("[data-header-card]");
    const ringEl =
      document.querySelector("[data-fit-ring] [role='img']") ??
      document.querySelector("[data-fit-ring]");
    const aside = document.querySelector("[data-passport-aside]");
    const verdict = document.querySelector("[data-verdict-bar]");
    const about = document.querySelector("[data-section='about']");
    const title = document.querySelector("[data-job-detail] h1");
    const applyLink = document.querySelector("main a[href*='/apply/']");
    const mobileBar = document.querySelector("[data-mobile-bar]");
    const mobileApply = mobileBar ? mobileBar.querySelector("a[href*='/apply/']") : null;

    const sections = Array.from(document.querySelectorAll("[data-section]")).map((el) => ({
      section: el.getAttribute("data-section"),
      expanded: el.getAttribute("data-expanded") === "true",
      visibleContent: Array.from(el.children).some((c) => c.id.endsWith("-panel")),
    }));
    const expanded = sections.filter((s) => s.expanded).map((s) => s.section);

    // Every heading must have text and content after it.
    const headings = Array.from(document.querySelectorAll("main h2, main h3"));
    const badHeadings = headings
      .filter((h) => {
        const text = (h.textContent || "").trim();
        if (!text) return true;
        const next = h.nextElementSibling;
        const hasNext =
          next && ((next.textContent || "").trim().length > 0 || next.querySelector("*") !== null);
        return !hasNext;
      })
      .map((h) => h.outerHTML.slice(0, 120));

    // Tap targets inside the page and the mobile bar (48px, tolerance 2px).
    const interactive = Array.from(
      document.querySelectorAll(
        "main a[href], main button, main [role='button'], main summary, main input, main textarea, main select, [data-mobile-bar] a[href], [data-mobile-bar] button",
      ),
    ).filter(vis);
    const smallTargets = interactive
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          label: (el.getAttribute("aria-label") || el.textContent || el.getAttribute("href") || "")
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 50),
          w: Math.round(r.width),
          h: Math.round(r.height),
        };
      })
      .filter((t) => t.w < 46 || t.h < 46)
      .slice(0, 12);

    // Nested scroll containers.
    const nestedScrollers = Array.from(document.querySelectorAll("main *"))
      .filter((el) => {
        if (!vis(el)) return false;
        const s = getComputedStyle(el);
        const scrollable = ["auto", "scroll", "overlay"].includes(s.overflowY);
        return scrollable && el.scrollHeight > el.clientHeight + 2;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);

    const text = document.querySelector("main")?.innerText || "";
    const askButtons = Array.from(document.querySelectorAll("[data-ask-employer-open]")).filter(
      vis,
    );

    return {
      headerRadius: header ? getComputedStyle(header).borderTopLeftRadius : null,
      ring: rect(ringEl),
      aside: {
        rect: rect(aside),
        position: aside ? getComputedStyle(aside).position : null,
        top: aside ? getComputedStyle(aside).top : null,
      },
      verdict: rect(verdict),
      about: rect(about),
      title: rect(title),
      apply: rect(applyLink),
      mobileBar: rect(mobileBar),
      mobileApply: rect(mobileApply),
      expanded,
      sections,
      badHeadings,
      smallTargets,
      nestedScrollers,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      has100: text.includes("100%"),
      hasCompatibility: /compatibility/i.test(text),
      ringValue: document.querySelector("[data-fit-ring]")?.getAttribute("data-fit-value") ?? null,
      ringLabel: ringEl?.getAttribute("aria-label") ?? null,
      verdictTone: verdict?.getAttribute("data-verdict-tone") ?? null,
      verdictCopy: document.querySelector("[data-verdict-copy]")?.textContent?.trim() ?? null,
      passportCounts: document.querySelector("[data-passport-counts]")?.textContent?.trim() ?? null,
      askButtons: askButtons.map((b) => ({
        where: b.getAttribute("data-ask-employer-open"),
        label: (b.textContent || "").trim(),
      })),
    };
  });
}

async function expandDetails(page) {
  const btn = page.getByRole("button", { name: "Show accessibility details" });
  if (!(await btn.count())) return { opened: false };
  await btn.first().click({ timeout: 8000 });
  await page.waitForTimeout(250);
  const data = await page.evaluate(() => {
    const groups = Array.from(document.querySelectorAll("[data-access-group]"));
    const labels = groups.flatMap((g) =>
      Array.from(g.querySelectorAll("li")).map((li) =>
        (li.querySelector("span")?.textContent || li.textContent || "").trim(),
      ),
    );
    const summary = document.querySelector("[data-section='accessibility-details'] p")?.textContent;
    const row = document.querySelector("[data-not-stated-row] strong")?.textContent;
    return { groupCount: groups.length, labels, summary, row };
  });
  await page.getByRole("button", { name: "Hide accessibility details" }).click({ timeout: 8000 });
  await page.waitForTimeout(150);
  return { opened: true, ...data };
}

async function askDialogCheck(page) {
  const visible = await page.evaluate(() =>
    Array.from(document.querySelectorAll("[data-ask-employer-open]"))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.display !== "none" && s.visibility !== "hidden";
      })
      .map((el) => el.getAttribute("data-ask-employer-open")),
  );
  const results = [];
  for (const where of visible) {
    const btn = page.locator(`[data-ask-employer-open="${where}"]`).first();
    await btn.click();
    await page.waitForTimeout(300);
    const dialog = page.locator('[role="dialog"]').filter({ hasText: "Ask the employer" }).last();
    const open = await dialog.isVisible().catch(() => false);
    const title = open ? ((await dialog.locator("h2").first().textContent()) || "").trim() : "";
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const closed = !(await dialog.isVisible().catch(() => false));
    results.push({ where, open, title, closed });
  }
  return results;
}

async function capture() {
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await newContext(mode, vp);
      const page = await context.newPage();
      await openJob(page);
      await page.screenshot({
        path: path.join(outDir, `job-detail-${vp.name}-${mode}.png`),
        fullPage: true,
      });
      console.log("captured", `job-detail-${vp.name}-${mode}.png`);
      await context.close();
    }
  }
}

async function verifyAll() {
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await newContext(mode, vp);
      const page = await context.newPage();
      await openJob(page);
      const axe = await new AxeBuilder({ page }).analyze();
      report.axe.push({
        theme: mode,
        width: vp.width,
        violations: axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 3).map((n) => n.target),
        })),
      });
      check(`axe 0 violations ${mode} ${vp.width}`, axe.violations.length === 0, {
        count: axe.violations.length,
        ids: axe.violations.map((v) => v.id),
      });
      const contrast = await contrastCheck(page);
      report.metrics[`${vp.name}-${mode}`] = {
        contrastChecked: contrast.checked,
        contrastFailures: contrast.failureCount,
        contrastSample: contrast.failures.slice(0, 5),
      };
      check(`contrast ${mode} ${vp.width}`, contrast.failureCount === 0, {
        checked: contrast.checked,
        failures: contrast.failureCount,
        sample: contrast.failures.slice(0, 3),
      });
      if (mode === "light") {
        const m = await baseMetrics(page);
        const details = await expandDetails(page);
        const dialogs = await askDialogCheck(page);
        report.metrics[vp.name] = { ...m, details, dialogs };

        // Layout/size checks.
        check(`header radius 36 ${vp.width}`, m.headerRadius === "36px", m.headerRadius);
        const ringSize = vp.width >= 640 ? 104 : 76;
        check(
          `fit ring ${ringSize}px ${vp.width}`,
          m.ring &&
            Math.abs(m.ring.width - ringSize) <= 2 &&
            Math.abs(m.ring.height - ringSize) <= 2,
          m.ring,
        );
        if (vp.width === 1440) {
          check(
            "right column 380px 1440",
            m.aside.rect && Math.abs(m.aside.rect.width - 380) <= 2,
            m.aside.rect,
          );
          check(
            "sticky right column at 24px 1440",
            m.aside.position === "sticky" && m.aside.top === "24px",
            { position: m.aside.position, top: m.aside.top },
          );
        }
        check(`48px targets ${vp.width}`, m.smallTargets.length === 0, m.smallTargets);
        check(
          `no horizontal overflow ${vp.width}`,
          m.horizontalOverflow === false,
          m.horizontalOverflow,
        );
        check(`no nested scrollers ${vp.width}`, m.nestedScrollers.length === 0, m.nestedScrollers);
        check(
          `expanded sections on load <= 1 and only About ${vp.width}`,
          m.expanded.length === 1 && m.expanded[0] === "about",
          m.expanded,
        );
        check(`no empty headings ${vp.width}`, m.badHeadings.length === 0, m.badHeadings);
        check(`no 100% compatibility text ${vp.width}`, !m.has100 && !m.hasCompatibility, {
          has100: m.has100,
          hasCompatibility: m.hasCompatibility,
        });

        // Counts agree with the Passport and the ring.
        const verdictNums = (m.verdictCopy || "").match(/\d+/g)?.map(Number) ?? [];
        const ringNums = (m.ringValue || "").split("/").map(Number);
        const countsNums = (m.passportCounts || "").match(/\d+/g)?.map(Number) ?? [];
        check(
          `counts agree (ring vs verdict vs Passport) ${vp.width}`,
          m.ringValue === "3/5" &&
            m.ringLabel === "3 of 5 needs confirmed" &&
            m.verdictTone === "unknown" &&
            m.verdictCopy ===
              "Fits 3 of your 5 access needs. 2 are not stated yet, so ask the employer before you apply." &&
            verdictNums.join(",") === "3,5,2" &&
            ringNums.join(",") === "3,5" &&
            countsNums.join(",") === "0,2",
          {
            ring: m.ringValue,
            label: m.ringLabel,
            verdict: m.verdictCopy,
            counts: m.passportCounts,
          },
        );
        const uniqueUnknown = new Set(m.passportCounts.match(/\d+ unknown/g) || []);
        check(`one unknown count on page ${vp.width}`, uniqueUnknown.size === 1, [
          ...uniqueUnknown,
        ]);
        check(
          `no duplicate labels in Accessibility details ${vp.width}`,
          details.opened &&
            details.labels.length > 0 &&
            new Set(details.labels).size === details.labels.length,
          details.labels,
        );
        const stated = Number((details.summary || "").match(/(\d+) stated/)?.[1]);
        const notStated = Number((details.summary || "").match(/(\d+) not stated/)?.[1]);
        const rowCount = Number((details.row || "").match(/(\d+)/)?.[1]);
        check(
          `stated + not stated agree with the dashed row ${vp.width}`,
          Number.isFinite(stated) && Number.isFinite(notStated) && rowCount === notStated,
          { stated, notStated, rowCount },
        );

        // Ask buttons visible at once and all open the same dialog.
        const expectedAsks = vp.width === 1440 ? ["verdict", "passport"] : ["mobile-bar"];
        check(
          `ask actions in view ${vp.width}`,
          m.askButtons.length === expectedAsks.length &&
            expectedAsks.every((where) => m.askButtons.some((b) => b.where === where)),
          m.askButtons,
        );
        check(
          `all Ask buttons open the same dialog ${vp.width}`,
          dialogs.length > 0 &&
            dialogs.every((d) => d.open && d.title === "Ask the employer" && d.closed),
          dialogs,
        );

        // Above-the-fold checks.
        if (vp.width === 1440) {
          const fold = {
            verdictBottom: m.verdict?.bottom,
            ringBottom: m.ring?.bottom,
            applyBottom: m.apply?.bottom,
            aboutTop: m.about?.top,
          };
          check(
            "1440 fold: verdict, ring, Apply now, About start visible",
            m.verdict &&
              m.verdict.bottom <= 900 &&
              m.ring &&
              m.ring.bottom <= 900 &&
              m.apply &&
              m.apply.bottom <= 900 &&
              m.about &&
              m.about.top < 900,
            fold,
          );
        }
        if (vp.width === 390) {
          const fold = {
            titleBottom: m.title?.bottom,
            verdictTop: m.verdict?.top,
            mobileApply: m.mobileApply,
          };
          check(
            "390 fold: title, verdict and sticky Apply now visible",
            m.title &&
              m.title.bottom <= 844 &&
              m.verdict &&
              m.verdict.top < 844 &&
              m.mobileApply &&
              m.mobileApply.top >= 0 &&
              m.mobileApply.bottom <= 844,
            fold,
          );
        }
        if (vp.width === 768) {
          // Passport card is the first section after the header.
          const order = await page.evaluate(() => {
            const header = document.querySelector("[data-header-card]")?.getBoundingClientRect();
            const passport = document
              .querySelector("[data-passport-card]")
              ?.getBoundingClientRect();
            const about = document.querySelector("[data-section='about']")?.getBoundingClientRect();
            return {
              passportAfterHeader: header && passport ? passport.top >= header.bottom - 1 : null,
              passportBeforeAbout: passport && about ? passport.top < about.top : null,
            };
          });
          check(
            "768: Passport card directly after header",
            order.passportAfterHeader && order.passportBeforeAbout,
            order,
          );
        }
      }
      await context.close();
    }
  }

  /* Keyboard path: results -> View job -> Ask employer -> Apply */
  {
    const vp = VIEWPORTS[0];
    const context = await newContext("light", vp);
    const page = await context.newPage();
    await page.goto(`${base}/jobs`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-job-card]", { timeout: 30000 });
    await dismissTour(page);
    const viewJob = page.locator("[data-job-card] a", { hasText: "View job" }).first();
    await viewJob.focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector("[data-job-detail]", { timeout: 15000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await dismissTour(page);
    const ask = page.locator('[data-ask-employer-open="verdict"]');
    await ask.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const askDialog = page
      .locator('[role="dialog"]')
      .filter({ hasText: "Ask the employer" })
      .last();
    const dialogOpen = await askDialog.isVisible().catch(() => false);
    const dialogText = dialogOpen ? ((await askDialog.innerText()) || "").slice(0, 120) : "";
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const apply = page.locator("main a[href*='/apply/']").first();
    await apply.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/apply\//, { timeout: 10000 }).catch(() => {});
    const applyUrl = page.url();
    report.verify.keyboard = { dialogOpen, dialogText, applyUrl };
    check("keyboard path opens the job page", true, page.url());
    check("keyboard path: Ask employer opens dialog", dialogOpen, { dialogText });
    check("keyboard path: Apply now navigates", /\/apply\//.test(applyUrl), applyUrl);
    await context.close();
  }

  /* Listen to this job button and Alt+R do not throw; reduced motion; CLS */
  {
    const vp = VIEWPORTS[0];
    const context = await newContext("light", vp, NEEDS, { reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await openJob(page);
    const listen = page.locator("[data-listen-job]");
    const hasListen = (await listen.count()) > 0;
    if (hasListen)
      await listen
        .first()
        .click()
        .catch(() => {});
    await page.waitForTimeout(200);
    await page.keyboard.press("Alt+r").catch(() => {});
    await page.waitForTimeout(200);
    const state = await page.evaluate(() => ({
      cls: Math.round(window.__cls * 10000) / 10000,
      animated: Array.from(document.querySelectorAll("main *")).filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== "none" && parseFloat(s.animationDuration) > 0.01;
      }).length,
      hasPassport: Boolean(document.querySelector("[data-hands-free-read-target='passport']")),
      hasPassportHeading: Boolean(document.getElementById("passport-heading")),
      listenPressed: document.querySelector("[data-listen-job]")?.getAttribute("aria-pressed"),
      listenLabel: (document.querySelector("[data-listen-job]")?.textContent || "").trim(),
    }));
    report.verify.listen = state;
    check("Listen to this job button present", hasListen, state.listenLabel);
    check(
      "Passport target for Alt+R present",
      state.hasPassport && state.hasPassportHeading,
      state,
    );
    check("reduced motion: no animations running", state.animated === 0, state.animated);
    check("layout shift (CLS) <= 0.02", state.cls <= 0.02, state.cls);
    await context.close();
  }

  /* No needs state: verdict asks to set needs and shows no Ask button */
  {
    const vp = VIEWPORTS[2];
    const context = await newContext("light", vp, []);
    const page = await context.newPage();
    await openJob(page);
    const s = await page.evaluate(() => ({
      tone: document.querySelector("[data-verdict-bar]")?.getAttribute("data-verdict-tone"),
      copy: document.querySelector("[data-verdict-copy]")?.textContent?.trim(),
      askButtons: document.querySelectorAll("[data-ask-employer-open]").length,
    }));
    report.verify.noNeeds = s;
    check(
      "no needs: verdict says set needs and no Ask button",
      s.tone === "none" &&
        s.copy === "Set your access needs to see how this job supports you." &&
        s.askButtons === 0,
      s,
    );
    await context.close();
  }

  const failed = report.checks.filter((c) => !c.passed);
  console.log(`\nchecks: ${report.checks.length - failed.length}/${report.checks.length} passed`);
}

if (captureDir) await capture();
if (verify) await verifyAll();
await browser.close();
writeFileSync(
  path.join(root, "docs", "jobs", "job-detail-results.json"),
  JSON.stringify(report, null, 2),
);
console.log("wrote docs/jobs/job-detail-results.json");
