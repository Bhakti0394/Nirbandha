import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import Database from "better-sqlite3";

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const PORT = Number(process.env["E2E_PORT"] ?? 8123);
export const BASE_URL = process.env["E2E_BASE_URL"] ?? `http://127.0.0.1:${PORT}`;
export const DEMO_JOB_ID = "demo-loop-pixelmint-designer";
export const DEMO_JOB_URL = `${BASE_URL}/jobs/${DEMO_JOB_ID}`;

/**
 * MongoDB mode. Set MONGODB_URI to run the same e2e suite against a live
 * MongoDB server instead of SQLite. Every test process gets its own database
 * name, so runs never share or delete each other's rows.
 */
function mongoTestUri(raw) {
  if (!raw) return null;
  const uri = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!uri.startsWith("mongodb")) return null;
  const queryIndex = uri.indexOf("?");
  const query = queryIndex >= 0 ? uri.slice(queryIndex) : "";
  const base = queryIndex >= 0 ? uri.slice(0, queryIndex) : uri;
  const slash = base.indexOf("/", base.indexOf("://") + 3);
  const host = slash >= 0 ? base.slice(0, slash) : base;
  const currentDb = slash >= 0 ? base.slice(slash + 1) : "";
  const dbBase = currentDb || process.env["MONGODB_DB_NAME"] || "ableo";
  return `${host}/${dbBase}_e2e_${process.pid}_${Date.now().toString(36)}${query}`;
}

export const MONGO_URI = mongoTestUri(
  process.env["MONGODB_URI"] || process.env["MONGO_URI"] || process.env["MONGODB_URL"] || "",
);
export const USING_MONGO = Boolean(MONGO_URI);

function adapterEnv(dbPath) {
  const env = {
    ...process.env,
    ABLEO_AUTH_DB: dbPath,
    ABLEO_SEED_DEMO: "true",
    REQUIRE_EMAIL_VERIFICATION: "false",
  };
  if (USING_MONGO) {
    env["MONGODB_URI"] = MONGO_URI;
  } else {
    delete env["MONGODB_URI"];
    delete env["MONGO_URI"];
    delete env["MONGODB_URL"];
  }
  return env;
}

export const CREDENTIALS = {
  employer: { email: "employer@nirbandha.example", password: "demo1234" },
  candidate: { email: "komal@nirbandha.example", password: "demo1234" },
};

export function findChrome() {
  const candidates = [
    process.env["CHROME_PATH"],
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error("No Chrome or Edge executable found. Set CHROME_PATH.");
}

export function freshDbPath(label = "e2e") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `nirbandha-${label}-`));
  return path.join(dir, "ableo-auth.sqlite");
}

export function seedDemoDb(dbPath) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/seed-demo.mjs"], {
      cwd: repoRoot,
      env: adapterEnv(dbPath),
      stdio: "pipe",
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(`seed-demo failed (${code}): ${err || out}`));
    });
  });
}

export async function countDemoState(dbPath) {
  if (USING_MONGO) {
    const { MongoClient } = await import("mongodb");
    const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 8000 });
    await client.connect();
    try {
      const db = client.db();
      const count = (name) => db.collection(name).countDocuments();
      return {
        storage: "mongodb",
        dbName: db.databaseName,
        users: await count("users"),
        jobs: await count("employer_jobs"),
        statements: await count("job_access_statements"),
        questions: await count("job_questions"),
        answers: await count("job_answers"),
      };
    } finally {
      await client.close();
    }
  }
  const db = new Database(dbPath, { readonly: true });
  const one = (sql) => db.prepare(sql).get().c;
  const result = {
    storage: "sqlite",
    users: one("SELECT COUNT(*) AS c FROM users"),
    jobs: one("SELECT COUNT(*) AS c FROM employer_jobs"),
    statements: one("SELECT COUNT(*) AS c FROM job_access_statements"),
    questions: one("SELECT COUNT(*) AS c FROM job_questions"),
    answers: one("SELECT COUNT(*) AS c FROM job_answers"),
  };
  db.close();
  return result;
}

/** Drop the per-run MongoDB test database (no-op in SQLite mode). */
export async function cleanupE2eMongo() {
  if (!USING_MONGO) return;
  const { MongoClient } = await import("mongodb");
  const client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  await client.connect();
  try {
    await client.db().dropDatabase();
  } finally {
    await client.close();
  }
}

export async function startServer(dbPath) {
  const child = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "dev",
      "--port",
      String(PORT),
      "--strictPort",
      "--host",
      "127.0.0.1",
    ],
    {
      cwd: repoRoot,
      env: adapterEnv(dbPath),
      stdio: "pipe",
    },
  );
  let log = "";
  child.stdout.on("data", (chunk) => (log += chunk));
  child.stderr.on("data", (chunk) => (log += chunk));
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Vite dev server exited early:\n${log}`);
    }
    try {
      const res = await fetch(BASE_URL, { redirect: "manual" });
      if (res.status < 500) return { child, getLog: () => log };
    } catch {
      // not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  child.kill();
  throw new Error(`Vite dev server did not start in 90s:\n${log}`);
}

export async function stopServer(server) {
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(server.child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.child.kill();
    }
  } catch {
    // ignore
  }
  // Wait until the port stops answering. Otherwise the next script's readiness
  // check can answer from this server while it shuts down, and its first page
  // load then hangs.
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await fetch(BASE_URL, { redirect: "manual" });
    } catch {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

export async function launchBrowser() {
  return chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--disable-gpu", "--no-first-run", "--no-default-browser-check"],
  });
}

/** Wait until SSR markup is hydrated enough for clicks and controlled inputs. */
export async function waitForHydration(page, extraMs = 700) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(extraMs);
}

export async function gotoReady(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await waitForHydration(page);
}

export async function signIn(context, role, redirect) {
  const page = await context.newPage();
  const creds = CREDENTIALS[role];
  const search = new URLSearchParams({ role });
  if (redirect) search.set("redirect", redirect);
  const label = role === "employer" ? "Sign in as employer" : "Sign in as user";
  await gotoReady(page, `${BASE_URL}/login?${search.toString()}`);
  try {
    await page.waitForSelector("#email", { timeout: 3_000 });
  } catch {
    await page.getByRole("button", { name: /Use email/i }).click();
    await page.waitForSelector("#email", { timeout: 30_000 });
  }
  // Retry if a click landed before hydration finished. A cold Vite cache reloads
  // the page once while it optimizes dependencies, so each attempt is short.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page.fill("#email", creds.email);
    await page.fill("#password", creds.password);
    try {
      await page
        .locator(`button[type="submit"]`, { hasText: new RegExp(label, "i") })
        .click({ timeout: 5_000 });
    } catch {
      await waitForHydration(page);
      continue;
    }
    try {
      await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
        timeout: 8_000,
      });
      break;
    } catch {
      await waitForHydration(page);
    }
  }
  await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
    timeout: 20_000,
  });
  await waitForHydration(page, 500);
  return page;
}

export async function waitForText(page, text, timeout = 12_000) {
  await page
    .getByText(text, { exact: false })
    .filter({ visible: true })
    .first()
    .waitFor({ state: "visible", timeout });
}

/**
 * Turn off animations for deterministic measurements, then set the theme the
 * same way the accessibility panel stores it (theme + highContrast tokens).
 */
export async function applyTheme(page, theme, highContrast) {
  await page.evaluate(
    ({ theme, highContrast }) => {
      const key = "accesspath:state:v5";
      let state = {};
      try {
        state = JSON.parse(window.localStorage.getItem(key) || "{}");
      } catch {
        state = {};
      }
      window.localStorage.setItem(key, JSON.stringify({ ...state, theme, highContrast }));
    },
    { theme, highContrast },
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(page);
}

export async function setViewport(page, width, height = 900) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(150);
}

export async function axeViolations(page, selector) {
  const axePath = path.join(repoRoot, "node_modules", "axe-core", "axe.min.js");
  await page.evaluate(() => {
    if (document.querySelector("script[data-axe-runtime]")) return;
    // placeholder so repeated calls do not add duplicate scripts
    const marker = document.createElement("meta");
    marker.setAttribute("data-axe-runtime", "true");
    document.head.appendChild(marker);
  });
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async (selector) => {
    const target = selector ? document.querySelector(selector) : document.body;
    if (!target)
      return [{ id: "missing-target", impact: "critical", nodes: [{ target: [selector] }] }];
    const results = await axe.run(target, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"],
      },
      resultTypes: ["violations"],
    });
    return results.violations.map((item) => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      nodes: item.nodes.slice(0, 4).map((node) => ({
        target: node.target,
        summary: (node.failureSummary || "").split("\n").slice(0, 2).join(" "),
      })),
    }));
  }, selector);
}
