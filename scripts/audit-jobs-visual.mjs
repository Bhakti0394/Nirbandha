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
// Two saved needs for the above-the-fold check, as in the first-run audit.
const FOLD_NEEDS = ["screen_reader", "captioned_meetings"];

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
  await page.goto(`${base}/jobs`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-job-card]", { timeout: 30000 });
  await page.waitForLoadState("networkidle").catch(() => {});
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

    // Tags per card (best match, sample, trust) and need pills separately.
    const cards = Array.from(document.querySelectorAll("[data-job-card]"));
    const tagCounts = cards.map(
      (el) => el.querySelectorAll('[data-card-chip]:not([data-card-chip="need"])').length,
    );
    const needPillCounts = cards.map((el) => el.querySelectorAll('[data-card-chip="need"]').length);

    const needsEditors = Array.from(
      document.querySelectorAll('[data-needs-editor="true"], [id^="need-"], button'),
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
        const isChoice =
          el.tagName === "INPUT" ||
          el.getAttribute("role") === "checkbox" ||
          el.getAttribute("role") === "radio";
        const target = isChoice ? (el.closest("li") ?? el.closest("label") ?? el) : el;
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
      tagCounts,
      maxTagsPerCard: tagCounts.length ? Math.max(...tagCounts) : 0,
      needPillCounts,
      needsEditorDialogsInDom: editorDialogs,
      saveNeedsButtons: needsEditors.filter(
        (el) => (el.textContent || "").trim().toLowerCase() === "save my needs",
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
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
    };
    const parseAlpha = (s) => {
      s = String(s).trim();
      if (s.endsWith("%")) return parseFloat(s) / 100;
      const n = parseFloat(s);
      return Number.isNaN(n) ? 1 : n;
    };
    const parseNum = (s, scale) => {
      s = String(s).trim();
      if (s.endsWith("%")) return (parseFloat(s) / 100) * scale;
      return parseFloat(s);
    };
    const oklchToRgb = (L, C, H, a) => {
      const hr = (H * Math.PI) / 180;
      const labA = C * Math.cos(hr);
      const labB = C * Math.sin(hr);
      const l_ = L + 0.3963377774 * labA + 0.2158037573 * labB;
      const m_ = L - 0.1055613458 * labA - 0.0638541728 * labB;
      const s_ = L - 0.0894841775 * labA - 1.291485548 * labB;
      const l = l_ * l_ * l_;
      const m = m_ * m_ * m_;
      const s = s_ * s_ * s_;
      let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
      let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
      let b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
      const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
      r = Math.round(Math.min(1, Math.max(0, enc(r))) * 255);
      g = Math.round(Math.min(1, Math.max(0, enc(g))) * 255);
      b = Math.round(Math.min(1, Math.max(0, enc(b))) * 255);
      return { r, g, b, a };
    };
    const hslToRgb = (h, s, l, a) => {
      h = ((h % 360) + 360) % 360;
      s /= 100;
      l /= 100;
      const c = (1 - Math.abs(2 * l - 1)) * s;
      const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
      const m = l - c / 2;
      let r = 0,
        g = 0,
        b = 0;
      if (h < 60) {
        r = c;
        g = x;
      } else if (h < 120) {
        r = x;
        g = c;
      } else if (h < 180) {
        g = c;
        b = x;
      } else if (h < 240) {
        g = x;
        b = c;
      } else if (h < 300) {
        r = x;
        b = c;
      } else {
        r = c;
        b = x;
      }
      return {
        r: Math.round((r + m) * 255),
        g: Math.round((g + m) * 255),
        b: Math.round((b + m) * 255),
        a,
      };
    };
    const parse = (col) => {
      col = String(col).trim();
      // rgb / rgba
      let m = col.match(/rgba?\(([^)]+)\)/i);
      if (m) {
        const p = m[1]
          .split(/[,\s/]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        // handle "r g b / a" modern syntax
        let alpha = 1;
        const slash = m[1].indexOf("/");
        let rgbPart = m[1];
        if (slash >= 0) {
          alpha = parseAlpha(m[1].slice(slash + 1));
          rgbPart = m[1].slice(0, slash);
        }
        const nums = rgbPart
          .split(/[,\s]+/)
          .map(Number)
          .filter((n) => !Number.isNaN(n));
        if (nums.length >= 3) {
          return {
            r: nums[0],
            g: nums[1],
            b: nums[2],
            a: alpha === 1 && p.length > 3 && slash < 0 ? parseAlpha(p[3]) : alpha,
          };
        }
      }
      // hex
      m = col.match(/^#([0-9a-f]{3,8})$/i);
      if (m) {
        let h = m[1];
        if (h.length === 3)
          h = h
            .split("")
            .map((x) => x + x)
            .join("");
        const n = parseInt(h, 16);
        if (h.length === 6) return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: 1 };
        if (h.length === 8)
          return { r: (n >> 24) & 255, g: (n >> 16) & 255, b: (n >> 8) & 255, a: (n & 255) / 255 };
      }
      // hsl / hsla
      m = col.match(/hsla?\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner
          .split(/[\s,]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        if (nums.length >= 3) {
          const h = parseFloat(nums[0]);
          const s = parseNum(nums[1], 100);
          const l = parseNum(nums[2], 100);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          return hslToRgb(h, s, l, a);
        }
      }
      // oklch
      m = col.match(/oklch\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner.trim().split(/\s+/);
        if (nums.length >= 3) {
          const L = parseNum(nums[0], 1);
          const C = parseFloat(nums[1]);
          const H = parseFloat(nums[2]);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          return oklchToRgb(L, C, Number.isNaN(H) ? 0 : H, a);
        }
      }
      // oklab
      m = col.match(/oklab\(([^)]+)\)/i);
      if (m) {
        let inner = m[1];
        let alpha = 1;
        if (inner.includes("/")) {
          const parts = inner.split("/");
          inner = parts[0];
          alpha = parseAlpha(parts[1]);
        }
        const nums = inner.trim().split(/\s+/);
        if (nums.length >= 3) {
          const L = parseNum(nums[0], 1);
          const aLab = parseFloat(nums[1]);
          const bLab = parseFloat(nums[2]);
          const a = nums.length > 3 ? parseAlpha(nums[3]) : alpha;
          // oklab -> linear rgb (same as oklch but a,b given)
          const l_ = L + 0.3963377774 * aLab + 0.2158037573 * bLab;
          const m_ = L - 0.1055613458 * aLab - 0.0638541728 * bLab;
          const s_ = L - 0.0894841775 * aLab - 1.291485548 * bLab;
          const l = l_ * l_ * l_;
          const mm = m_ * m_ * m_;
          const s = s_ * s_ * s_;
          let r = 4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s;
          let g = -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s;
          let b = -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s;
          const enc = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);
          r = Math.round(Math.min(1, Math.max(0, enc(r))) * 255);
          g = Math.round(Math.min(1, Math.max(0, enc(g))) * 255);
          b = Math.round(Math.min(1, Math.max(0, enc(b))) * 255);
          return { r, g, b, a };
        }
      }
      return null;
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
    const ownBg = (el) => parse(getComputedStyle(el).backgroundColor);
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
          ownBg: cs.backgroundColor,
          bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`,
          html: el.outerHTML.slice(0, 160),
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
            maxTags: m.maxTagsPerCard,
            sortInfo: m.sortInfo,
            smallTargets: m.smallTargetsCount,
            nested: m.nestedScrollers.length,
            overflow: m.horizontalOverflow,
            contrastFailures: c.failureCount,
          }),
        );
      } else {
        const c = await contrastCheck(page);
        report.metrics[`${vp.name}-${mode}`] = {
          contrastChecked: c.checked,
          contrast: c,
          cards: await page.locator("[data-job-card]").count(),
        };
        console.log(
          `contrast ${mode} ${vp.name}: ${c.failureCount} failures of ${c.checked} (cards ${report.metrics[`${vp.name}-${mode}`].cards})`,
        );
      }
      await context.close();
    }
  }

  /* Above-the-fold check with two saved needs */
  report.verify.fold = {};
  for (const vp of VIEWPORTS) {
    const context = await newContext("light", vp, FOLD_NEEDS);
    const page = await context.newPage();
    await openJobs(page);
    const m = await pageMetrics(page);
    report.verify.fold[vp.name] = {
      firstCard: m.firstCard,
      heroBottom: m.heroBottom,
      maxTagsPerCard: m.maxTagsPerCard,
      needPillCounts: m.needPillCounts,
      sortInfo: m.sortInfo,
      smallTargetsCount: m.smallTargetsCount,
      nestedScrollers: m.nestedScrollers,
      horizontalOverflow: m.horizontalOverflow,
      needsEditorTriggers: m.needsEditorTriggers,
    };
    console.log(`fold ${vp.name}:`, JSON.stringify(report.verify.fold[vp.name]));
    await context.close();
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
      return {
        activeAnimations: animated.length,
        names: animated.slice(0, 5).map((e) => getComputedStyle(e).animationName),
      };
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
      {
        ...MODES.light,
        fontSize: "medium",
        motion: "reduced",
        profile: { accessibilityPreferences: NEEDS },
      },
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
    await page.goto(`${base}/jobs`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-job-card]", { timeout: 30000 });
    await page.waitForLoadState("networkidle").catch(() => {});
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
writeFileSync(
  path.join(root, "docs", "jobs", "visual-results.json"),
  JSON.stringify(report, null, 2),
);
console.log("wrote docs/jobs/visual-results.json");
