/**
 * Jobs page visual audit.
 *
 * Usage:
 *   node scripts/audit-jobs-visual.mjs --capture docs/audit/jobs-visual-before
 *   node scripts/audit-jobs-visual.mjs --capture docs/audit/jobs-visual-after --verify
 *
 * --capture <dir> writes screenshots for light, dark and contrast at 1440, 768 and 390.
 * --verify runs the measurable checks and writes docs/jobs/visual-results.json.
 */
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const base = args.includes("--base") ? args[args.indexOf("--base") + 1] : "http://127.0.0.1:8080";
const captureDir = args.includes("--capture") ? args[args.indexOf("--capture") + 1] : "";
const verify = args.includes("--verify");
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

const outDir = captureDir ? path.join(root, captureDir) : "";
if (outDir) mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const report = { base, axe: [], metrics: {}, verify: {} };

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
  const noThanks = page.getByRole("button", { name: /no thanks/i });
  try {
    await noThanks.waitFor({ state: "visible", timeout: 1200 });
    await noThanks.click();
    await page.waitForTimeout(150);
  } catch {
    // No tour prompt.
  }
}

async function openJobs(page) {
  await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
  await page.waitForSelector("[data-job-card]", { timeout: 30000 });
  await dismissTour(page);
  await page.waitForTimeout(500);
}

async function pageMetrics(page) {
  return page.evaluate(() => {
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
    const card = document.querySelector("[data-job-card]");
    const hero = document.querySelector("[data-jobs-hero]");
    const cardRect = card?.getBoundingClientRect();
    const heroRect = hero?.getBoundingClientRect();
    const firstCard = cardRect
      ? {
          top: Math.round(cardRect.top),
          bottom: Math.round(cardRect.bottom),
          fullyVisible: cardRect.top >= 0 && cardRect.bottom <= window.innerHeight,
          gapFromHeroBottom: heroRect ? Math.round(cardRect.top - heroRect.bottom) : null,
        }
      : null;

    // Chips and tags per card: every rounded pill/tag inside the card, not buttons.
    const cards = Array.from(document.querySelectorAll("[data-job-card]"));
    const chipCounts = cards.map((el) => el.querySelectorAll("[data-card-chip]").length);

    const needsEditors = Array.from(
      document.querySelectorAll(
        '[data-needs-editor="true"], [id^="need-"], button',
      ),
    ).filter(
      (el) =>
        el.matches("[data-needs-editor]") ||
        (el.textContent || "").trim().toLowerCase() === "save my needs",
    );
    // Count openable needs editor triggers vs dialogs: one dialog exists in the DOM.
    const editorDialogs = document.querySelectorAll('[role="dialog"] [id^="need-"]').length;

    const sortInfo = document.querySelector('[data-sort-info="true"]');
    const sortInfoRect = sortInfo?.getBoundingClientRect();
    const sortInfoState = sortInfo
      ? {
          exists: true,
          visible: visible(sortInfo),
          width: Math.round(sortInfoRect.width),
          height: Math.round(sortInfoRect.height),
        }
      : { exists: false, visible: false, width: 0, height: 0 };

    const main = document.querySelector("main") || document.body;
    const inHeader = (el) => Boolean(el.closest("header, nav"));
    const smallTargets = Array.from(main.querySelectorAll("button, a[href], input, select"))
      .filter((el) => visible(el) && !inHeader(el))
      .map((el) => {
        const target = el.tagName === "INPUT" && el.closest("label") ? el.closest("label") : el;
        const r = target.getBoundingClientRect();
        return {
          text: (el.getAttribute("aria-label") || el.textContent || el.id || "")
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 40),
          width: Math.round(r.width),
          height: Math.round(r.height),
        };
      })
      .filter((t) => t.height < 48);

    const nestedScrollers = Array.from(main.querySelectorAll("*"))
      .filter((el) => visible(el))
      .filter((el) => {
        const s = getComputedStyle(el);
        const scrolls = ["auto", "scroll"].includes(s.overflowY);
        const scrollsX = ["auto", "scroll"].includes(s.overflowX);
        return (
          (scrolls && el.scrollHeight > el.clientHeight + 1) ||
          (scrollsX && el.scrollWidth > el.clientWidth + 1)
        );
      })
      .map((el) => el.tagName + "." + String(el.className).slice(0, 40));

    return {
      firstCard,
      heroBottom: heroRect ? Math.round(heroRect.bottom) : null,
      chipCounts,
      maxChipsPerCard: chipCounts.length ? Math.max(...chipCounts) : 0,
      needsEditorDialogsInDom: editorDialogs,
      saveNeedsButtons: needsEditors.filter((el) =>
        (el.textContent || "").trim().toLowerCase() === "save my needs",
      ).length,
      needsEditorTriggers: document.querySelectorAll("[data-needs-edit]").length,
      sortInfo: sortInfoState,
      smallTargets: smallTargets.slice(0, 20),
      smallTargetsCount: smallTargets.length,
      nestedScrollers,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
}

async function contrastCheck(page) {
  return page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return (
        r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none"
      );
    };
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
      const stack = [];
      while (node && node.nodeType === 1) {
        const c = parse(getComputedStyle(node).backgroundColor);
        if (c && c.a > 0) stack.push(c);
        node = node.parentElement;
      }
      let out = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = stack.length - 1; i >= 0; i--) out = blend(stack[i], out);
      return out;
    };
    const leaves = Array.from(
      document.querySelectorAll(
        "main p, main span, main a, main button, main h1, main h2, main h3, main h4, main label, main li, main strong, main small, main legend, main option",
      ),
    ).filter((el) => vis(el) && !el.closest(".sr-only") && el.textContent.trim());
    const failures = [];
    let checked = 0;
    for (const el of leaves) {
      const cs = getComputedStyle(el);
      const fg = parse(cs.color);
      if (!fg) continue;
      const bg = bgFor(el);
      const fgB = blend(fg, bg);
      const L1 = lum(fgB) + 0.05;
      const L2 = lum(bg) + 0.05;
      const ratio = Math.round((Math.max(L1, L2) / Math.min(L1, L2)) * 100) / 100;
      const px = parseFloat(cs.fontSize);
      const weight = parseInt(cs.fontWeight, 10) || 400;
      const large = px >= 24 || (px >= 18.66 && weight >= 700);
      const min = large ? 3 : 4.5;
      checked += 1;
      if (ratio < min) {
        failures.push({
          text: el.textContent.trim().slice(0, 40),
          ratio,
          min,
          px,
          color: cs.color,
          bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
        });
      }
    }
    return { checked, failures: failures.slice(0, 25), failureCount: failures.length };
  });
}

async function capture() {
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await newContext(mode, vp);
      const page = await context.newPage();
      await openJobs(page);
      await page.screenshot({
        path: path.join(outDir, `jobs-${vp.name}-${mode}.png`),
        fullPage: true,
      });
      console.log("captured", `jobs-${vp.name}-${mode}.png`);
      await context.close();
    }
  }
}

async function verifyAll() {
  /* Metrics and axe at each width and theme */
  for (const mode of Object.keys(MODES)) {
    for (const vp of VIEWPORTS) {
      const context = await newContext(mode, vp);
      const page = await context.newPage();
      await openJobs(page);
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
      console.log(`axe ${mode} ${vp.width}: ${axe.violations.length}`);
      if (mode === "light") {
        const m = await pageMetrics(page);
        const c = await contrastCheck(page);
        report.metrics[vp.name] = { ...m, contrastChecked: c.checked, contrast: c };
        console.log(
          `metrics ${vp.name}:`,
          JSON.stringify({
            firstCard: m.firstCard,
            heroBottom: m.heroBottom,
            maxChips: m.maxChipsPerCard,
            sortInfo: m.sortInfo,
            smallTargets: m.smallTargetsCount,
            nested: m.nestedScrollers.length,
            overflow: m.horizontalOverflow,
            contrastFailures: c.failureCount,
          }),
        );
      } else {
        const c = await contrastCheck(page);
        report.metrics[`${vp.name}-${mode}`] = { contrastChecked: c.checked, contrast: c };
        console.log(`contrast ${mode} ${vp.name}: ${c.failureCount} failures of ${c.checked}`);
      }
      await context.close();
    }
  }

  /* Reduced motion: no decorative animation running */
  {
    const vp = VIEWPORTS[0];
    const context = await newContext("light", vp, NEEDS, { reducedMotion: "reduce" });
    const page = await context.newPage();
    await openJobs(page);
    report.verify.reducedMotion = await page.evaluate(() => {
      const animated = Array.from(document.querySelectorAll("main *")).filter((el) => {
        const s = getComputedStyle(el);
        return s.animationName !== "none" && parseFloat(s.animationDuration) > 0.01;
      });
      return { activeAnimations: animated.length, names: animated.slice(0, 5).map((e) => getComputedStyle(e).animationName) };
    });
    await context.close();
  }

  /* Mobile filter sheet and hero stacking */
  {
    const vp = VIEWPORTS[2];
    const context = await newContext("light", vp);
    const page = await context.newPage();
    await openJobs(page);
    const filterBtn = page.getByRole("button", { name: /^filters/i }).first();
    const hasFiltersButton = await filterBtn.isVisible().catch(() => false);
    if (hasFiltersButton) {
      await filterBtn.click();
      await page.waitForTimeout(400);
      const dialog = page.locator('[role="dialog"]').first();
      const sheetVisible = await dialog.isVisible().catch(() => false);
      const applyBtn = page.getByRole("button", { name: /show \d+ jobs?/i }).first();
      const applyVisible = await applyBtn.isVisible().catch(() => false);
      // Escape closes
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
      const closedByEscape = !(await dialog.isVisible().catch(() => false));
      report.verify.mobileSheet = { hasFiltersButton, sheetVisible, applyVisible, closedByEscape };
      if (sheetVisible) {
        await filterBtn.click().catch(() => {});
        await page.waitForTimeout(300);
        if (outDir) {
          await page.screenshot({
            path: path.join(outDir, "jobs-390-filters-sheet.png"),
            fullPage: false,
          });
        }
      }
    } else {
      report.verify.mobileSheet = { hasFiltersButton: false };
    }
    await context.close();
  }

  /* Layout shift while results load */
  {
    const vp = VIEWPORTS[0];
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    await context.addInitScript(
      (state) => {
        window.localStorage.setItem("accesspath:state:v5", JSON.stringify(state));
        window.localStorage.setItem("nirbandha:coach-strip-v1", "1");
        window.localStorage.setItem("nirbandha:coach-ask-v1", "1");
      },
      { ...MODES.light, fontSize: "medium", motion: "reduced", profile: { accessibilityPreferences: NEEDS } },
    );
    const page = await context.newPage();
    await page.addInitScript(() => {
      window.__cls = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__cls += entry.value;
        }
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(`${base}/jobs`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-job-card]", { timeout: 30000 });
    await page.waitForTimeout(800);
    report.verify.layoutShift = await page.evaluate(() => ({
      cls: Math.round(window.__cls * 10000) / 10000,
    }));
    await context.close();
  }

  /* Web-search opt-in defaults off and is reachable with a search */
  {
    const vp = VIEWPORTS[0];
    const context = await newContext("light", vp);
    const page = await context.newPage();
    await page.goto(`${base}/jobs?q=developer`, { waitUntil: "networkidle" });
    await page.waitForSelector("[data-job-card]", { timeout: 30000 });
    await page.waitForTimeout(400);
    const toggle = page.locator("#web-search-opt-in");
    const exists = (await toggle.count()) > 0;
    let defaultOff = false;
    let reachable = false;
    if (exists) {
      defaultOff = !(await toggle.isChecked());
      await toggle.scrollIntoViewIfNeeded();
      reachable = await toggle.isVisible();
    }
    report.verify.webSearch = { exists, defaultOff, reachable };
    await context.close();
  }

  console.log("verify:", JSON.stringify(report.verify, null, 2));
}

if (captureDir) await capture();
if (verify) await verifyAll();
await browser.close();
writeFileSync(path.join(root, "docs", "jobs", "visual-results.json"), JSON.stringify(report, null, 2));
console.log("wrote docs/jobs/visual-results.json");
