/**
 * Layout guard for the public shell.
 *
 * Fails when the header or the landing hero loses its centred max width, when
 * the root font size is not the browser default, or when Hand mode styling
 * changes page-level layout instead of only interactive controls.
 *
 * Usage: start the dev server, then run
 *   node scripts/check-layout.mjs [baseUrl]
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import WebSocket from "ws";

const BASE = process.argv[2] || "http://127.0.0.1:8080";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9334;
const PROFILE = "C:/Users/bhakti/AppData/Local/Temp/edge-layout-check";
mkdirSync(PROFILE, { recursive: true });

const HEADER_MAX = 1280;
const HERO_MAX = 1152;
const VIEWPORTS = [
  { width: 1920, height: 1080, h1: "60px" },
  // 1366 px is above the lg breakpoint, so the hero heading is still text-6xl.
  { width: 1366, height: 768, h1: "60px" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MEASURE = `(() => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height), fs: cs.fontSize, maxW: cs.maxWidth, cls: (el.className || "").toString() };
  };
  const header = document.querySelector("header");
  const h1 = document.querySelector("h1");
  let grid = h1;
  while (grid && !/(^|\\s)grid(\\s|$)/.test(grid.className || "")) grid = grid.parentElement;
  return JSON.stringify({
    rootFs: getComputedStyle(document.documentElement).fontSize,
    headerRow: box(header && header.firstElementChild),
    heroGrid: box(grid),
    h1: box(h1),
    scrollW: document.documentElement.scrollWidth,
    innerW: innerWidth,
  });
})()`;

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    }
  });
  return {
    ready: new Promise((r) => ws.on("open", r)),
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(myId, { resolve, reject });
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    },
    close: () => ws.close(),
  };
}

const failures = [];
const check = (ok, label, detail) => {
  if (ok) console.log(`  PASS  ${label}`);
  else {
    console.log(`  FAIL  ${label}  ${detail ?? ""}`);
    failures.push(label);
  }
};

const edge = spawn(
  EDGE,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    "--no-first-run",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let target = null;
for (let i = 0; i < 40 && !target; i++) {
  await sleep(300);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    target = (await res.json()).find((t) => t.type === "page");
  } catch {
    /* browser still starting */
  }
}
if (!target) {
  console.error("Could not start the headless browser.");
  edge.kill();
  process.exit(1);
}

const c = cdp(target.webSocketDebuggerUrl);
await c.ready;
await c.send("Page.enable");
await c.send("Runtime.enable");

const evaluate = async (expression) => {
  const r = await c.send("Runtime.evaluate", { expression, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
};

for (const vp of VIEWPORTS) {
  console.log(`\n${vp.width}x${vp.height}  ${BASE}/`);
  await c.send("Emulation.setDeviceMetricsOverride", {
    width: vp.width,
    height: vp.height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await c.send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "all" });
  await c.send("Page.navigate", { url: `${BASE}/` });
  // The dev server compiles on first request, so poll for the hero instead of
  // trusting a fixed delay.
  for (let i = 0; i < 30; i++) {
    await sleep(500);
    if (await evaluate("!!document.querySelector('header') && !!document.querySelector('h1')")) break;
  }
  await sleep(500);

  const before = JSON.parse(await evaluate(MEASURE));

  check(before.rootFs === "16px", "root font size is 16px", `got ${before.rootFs}`);
  check(
    before.headerRow && before.headerRow.maxW === `${HEADER_MAX}px`,
    `header row keeps max-width ${HEADER_MAX}px`,
    `got ${before.headerRow?.maxW}`,
  );
  check(
    before.headerRow && before.headerRow.w <= HEADER_MAX,
    `header row is at most ${HEADER_MAX}px wide`,
    `got ${before.headerRow?.w}px`,
  );
  const expectedMargin = Math.max(0, (vp.width - HEADER_MAX) / 2) + (vp.width >= 1024 ? 32 : 16);
  check(
    before.headerRow && before.headerRow.x >= expectedMargin - 40,
    "header keeps wide side margins",
    `x=${before.headerRow?.x}, expected about ${expectedMargin}`,
  );
  check(
    before.heroGrid && before.heroGrid.maxW === `${HERO_MAX}px`,
    `hero container keeps max-width ${HERO_MAX}px`,
    `got ${before.heroGrid?.maxW}`,
  );
  check(
    before.heroGrid && before.heroGrid.w <= HERO_MAX,
    `hero container is at most ${HERO_MAX}px wide`,
    `got ${before.heroGrid?.w}px`,
  );
  check(before.h1 && before.h1.fs === vp.h1, `hero heading is ${vp.h1}`, `got ${before.h1?.fs}`);
  check(
    before.scrollW <= before.innerW + 1,
    "page has no horizontal overflow",
    `scrollWidth ${before.scrollW} > ${before.innerW}`,
  );

  // Hand mode and gaze mode must only enlarge controls, never move the page.
  const toggled = JSON.parse(
    await evaluate(`(() => {
      const d = document.documentElement;
      d.dataset.handMode = "true";
      d.dataset.gazeMode = "true";
      const after = ${MEASURE};
      d.dataset.handMode = "false";
      d.dataset.gazeMode = "false";
      const restored = ${MEASURE};
      return JSON.stringify({ after: JSON.parse(after), restored: JSON.parse(restored) });
    })()`),
  );
  for (const state of ["after", "restored"]) {
    const m = toggled[state];
    if (!before.headerRow || !before.heroGrid || !before.h1) {
      check(false, "page shell found for Hand/Eye mode comparison", "no header, hero or h1");
      continue;
    }
    check(
      m.headerRow.w === before.headerRow.w && m.headerRow.h === before.headerRow.h,
      `header geometry unchanged (${state} Hand/Eye mode)`,
      `${m.headerRow.w}x${m.headerRow.h} vs ${before.headerRow.w}x${before.headerRow.h}`,
    );
    check(
      m.heroGrid.w === before.heroGrid.w,
      `hero width unchanged (${state} Hand/Eye mode)`,
      `${m.heroGrid.w} vs ${before.heroGrid.w}`,
    );
    check(
      m.rootFs === before.rootFs && m.h1.fs === before.h1.fs,
      `text size unchanged (${state} Hand/Eye mode)`,
      `${m.rootFs}/${m.h1.fs} vs ${before.rootFs}/${before.h1.fs}`,
    );
  }

  if (process.env.LAYOUT_SHOT_DIR) {
    const shot = await c.send("Page.captureScreenshot", { format: "png" });
    const png = `${process.env.LAYOUT_SHOT_DIR}/home-${vp.width}.png`;
    writeFileSync(png, Buffer.from(shot.data, "base64"));
    console.log(`  shot  ${png}`);
  }
}

c.close();
await sleep(400);
edge.kill();

console.log(failures.length ? `\n${failures.length} layout check(s) failed.` : "\nAll layout checks passed.");
process.exit(failures.length ? 1 : 0);
