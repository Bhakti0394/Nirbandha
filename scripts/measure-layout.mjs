import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import WebSocket from "ws";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const PORT = 9333;
const PROFILE = "C:/Users/bhakti/AppData/Local/Temp/edge-measure";
mkdirSync(PROFILE, { recursive: true });

const targets = process.argv.slice(2); // pairs: url|png

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.on("message", (raw) => {
    const msg = JSON.parse(raw.toString());
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  });
  const ready = new Promise((r) => ws.on("open", r));
  return {
    ready,
    send(method, params = {}) {
      const myId = ++id;
      return new Promise((resolve, reject) => {
        pending.set(myId, { resolve, reject });
        ws.send(JSON.stringify({ id: myId, method, params }));
      });
    },
    on(fn) {
      listeners.push(fn);
    },
    close() {
      ws.close();
    },
  };
}

const MEASURE = `(() => {
  const out = {};
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height),
      fs: cs.fontSize, lh: cs.lineHeight, maxW: cs.maxWidth, pl: cs.paddingLeft,
      pr: cs.paddingRight, ml: cs.marginLeft, mr: cs.marginRight,
      cls: (el.className || "").toString().slice(0, 260),
    };
  };
  const up = (el, test) => { let n = el; while (n && n !== document.body) { if (test(n)) return n; n = n.parentElement; } return null; };
  const html = document.documentElement;
  out.html = { attrs: [...html.attributes].map(a => a.name + "=" + a.value), rootFs: getComputedStyle(html).fontSize, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio };
  out.body = { attrs: [...document.body.attributes].map(a => a.name + "=" + a.value), cls: document.body.className, fs: getComputedStyle(document.body).fontSize };
  const header = document.querySelector("header");
  out.header = rect(header);
  out.headerRow = rect(header && header.firstElementChild);
  const h1 = document.querySelector("h1");
  out.h1 = rect(h1);
  out.h1text = h1 ? h1.textContent.trim().slice(0, 60) : null;
  const section = h1 && h1.closest("section");
  out.hero = rect(section);
  const grid = up(h1, (n) => /(^|\\s)grid(\\s|$)/.test(n.className || ""));
  out.heroGrid = rect(grid);
  const input = document.getElementById("hero-search");
  const card = input && up(input, (n) => /surface-card|rounded-3xl|rounded-2xl/.test(n.className || ""));
  out.searchCard = rect(card);
  out.input = rect(input);
  const nav = document.querySelector("header nav");
  out.nav = rect(nav);
  const main = document.getElementById("main");
  out.main = rect(main);
  out.mainFirst = rect(main && main.firstElementChild);
  return JSON.stringify(out);
})()`;

const edge = spawn(EDGE, [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  "--no-first-run",
  "--window-size=1920,1080",
  "about:blank",
], { stdio: "ignore" });

let list = null;
for (let i = 0; i < 40; i++) {
  await sleep(300);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    list = await res.json();
    if (list.length) break;
  } catch {}
}
if (!list) { console.error("no devtools"); edge.kill(); process.exit(1); }

const pageTarget = list.find((t) => t.type === "page");
const c = cdp(pageTarget.webSocketDebuggerUrl);
await c.ready;
await c.send("Page.enable");
await c.send("Runtime.enable");
await c.send("Emulation.setDeviceMetricsOverride", {
  width: Number(process.env.W || 1920),
  height: Number(process.env.H || 1080),
  deviceScaleFactor: 1,
  mobile: false,
});

for (const pair of targets) {
  const [url, png, mode] = pair.split("|");
  const origin = new URL(url).origin;
  await c.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
  await c.send("Page.navigate", { url });
  if (mode === "dark" || mode === "xlarge") {
    await sleep(1500);
    const state = mode === "dark" ? `{theme:"dark"}` : `{fontSize:"x-large"}`;
    await c.send("Runtime.evaluate", {
      expression: `localStorage.setItem("accesspath:state:v5", JSON.stringify(${state}))`,
    });
    await c.send("Page.reload", {});
  }
  await sleep(6000);
  const r = await c.send("Runtime.evaluate", { expression: MEASURE, returnByValue: true, awaitPromise: false });
  if (r.exceptionDetails) console.error("eval error", JSON.stringify(r.exceptionDetails).slice(0, 400));
  const val = r.result && r.result.value;
  console.log(`\n### ${url}`);
  console.log(val);
  if (png) {
    const shot = await c.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    writeFileSync(png, Buffer.from(shot.data, "base64"));
    console.log("saved " + png);
  }
}

c.close();
await sleep(500);
edge.kill();
process.exit(0);
