/**
 * Playwright verification for the desktop viewport fit of the sign-in and
 * sign-up pages.
 *
 * Run: node e2e/auth-fit.mjs
 */
import {
  BASE_URL,
  axeViolations,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";

const VIEWPORTS = [
  { label: "1920x915", width: 1920, height: 915 },
  { label: "1536x730", width: 1536, height: 730 },
  { label: "1440x800", width: 1440, height: 800 },
  { label: "1366x680", width: 1366, height: 680 },
  { label: "1280x720", width: 1280, height: 720 },
];

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function measure(page) {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const controls = [];
    const nodes = document.querySelectorAll(
      '.auth-page a[href], .auth-page button, .auth-page input, .auth-page select, .auth-page textarea, .auth-page [role="button"]',
    );
    for (const el of nodes) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none")
        continue;
      if (el.closest("[hidden]")) continue;
      const label = (
        el.textContent ||
        el.getAttribute("aria-label") ||
        el.getAttribute("id") ||
        el.tagName
      )
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 34);
      const inside = r.top >= -0.5 && r.bottom <= vh + 0.5 && r.left >= -0.5 && r.right <= vw + 0.5;
      if (!inside) {
        controls.push({ label, top: Math.round(r.top), bottom: Math.round(r.bottom) });
      }
    }
    const hidden = [];
    for (const sel of [
      ".auth-hero-sub",
      ".auth-tile-link span:last-child",
      ".auth-sub",
      ".auth-note",
    ]) {
      const el = document.querySelector(sel);
      if (el && getComputedStyle(el).display === "none") hidden.push(sel);
    }
    return {
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: vh,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: vw,
      outside: controls,
      hidden,
    };
  });
}

async function waitForTiles(page) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".auth-tile, .auth-form")).every(
        (el) => getComputedStyle(el).opacity === "1",
      ),
    undefined,
    { timeout: 8000 },
  );
}

async function main() {
  const dbPath = freshDbPath("auth-fit");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  const table = {};

  try {
    const pages = [
      ["signin", `${BASE_URL}/login`, "#email"],
      ["signup", `${BASE_URL}/login?mode=register&role=candidate`, "#full-name"],
    ];
    for (const [name, url, ready] of pages) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      await ctx.addInitScript(() => {
        try {
          localStorage.setItem("nirbandha:guide-seen-v1", "1");
        } catch {
          // ignore
        }
      });
      const page = await ctx.newPage();
      for (const vp of VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await gotoReady(page, url);
        await page.waitForSelector(ready);
        await waitForTiles(page);
        await page.waitForTimeout(200);
        const m = await measure(page);
        table[`${name} ${vp.label}`] = {
          scrollHeight: m.scrollHeight,
          innerHeight: m.innerHeight,
          hidden: m.hidden,
        };
        const noPageScroll = m.scrollHeight <= m.innerHeight;
        check(
          `${name} ${vp.label}: scrollHeight ${m.scrollHeight} <= innerHeight ${m.innerHeight}`,
          noPageScroll,
          `scrollH=${m.scrollHeight} innerH=${m.innerHeight} hidden=${
            m.hidden.join(",") || "none"
          }`,
        );
        check(
          `${name} ${vp.label}: no horizontal scroll`,
          m.scrollWidth <= m.innerWidth,
          `scrollW=${m.scrollWidth} innerW=${m.innerWidth}`,
        );
        check(
          `${name} ${vp.label}: every button and input fully inside the viewport`,
          m.outside.length === 0,
          m.outside.length
            ? `outside: ${m.outside.map((c) => `${c.label}[${c.top}-${c.bottom}]`).join("; ")}`
            : `all ${m.hidden.length ? `(hidden: ${m.hidden.join(", ")})` : ""}`.trim(),
        );
      }
      await ctx.close();
    }

    // axe on both pages, Sand theme.
    const axeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await axeCtx.addInitScript(() => {
      try {
        localStorage.setItem("nirbandha:guide-seen-v1", "1");
      } catch {
        // ignore
      }
    });
    const axePage = await axeCtx.newPage();
    for (const [name, url, ready] of pages) {
      await gotoReady(axePage, url);
      await axePage.waitForSelector(ready);
      await axePage.waitForTimeout(600);
      await waitForTiles(axePage);
      const violations = await axeViolations(axePage);
      check(
        `axe 0 violations (Sand): ${name}`,
        violations.length === 0,
        violations.map((v) => `${v.id}(${v.nodes[0]?.target?.join(" ")})`).join(", "),
      );
    }
    await axeCtx.close();
  } finally {
    await browser.close();
    await stopServer(server);
  }

  console.log("\nVIEWPORT TABLE (scrollHeight / innerHeight):");
  for (const vp of VIEWPORTS) {
    const s = table[`signin ${vp.label}`];
    const r = table[`signup ${vp.label}`];
    console.log(
      `${vp.label}: signin ${s?.scrollHeight}/${s?.innerHeight} (hidden: ${
        s?.hidden.join(", ") || "none"
      }) | signup ${r?.scrollHeight}/${r?.innerHeight} (hidden: ${r?.hidden.join(", ") || "none"})`,
    );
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
  console.error("Auth fit e2e crashed:", error);
  process.exitCode = 1;
});
