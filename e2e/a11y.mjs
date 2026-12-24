// Accessibility checks with axe-core: post-job, inbox, candidate Q&A.
// Themes: light, dark, high-contrast. Viewports: 1440 and 390.
import {
  BASE_URL,
  DEMO_JOB_URL,
  applyTheme,
  axeViolations,
  cleanupE2eMongo,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  setViewport,
  signIn,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const THEMES = [
  { label: "light", theme: "light", highContrast: false },
  { label: "dark", theme: "dark", highContrast: false },
  { label: "contrast", theme: "light", highContrast: true },
];
const VIEWPORTS = [
  { label: "1440", width: 1440, height: 900 },
  { label: "390", width: 390, height: 844 },
];

function formatViolations(violations) {
  return violations
    .map(
      (v) =>
        `${v.id}(${v.impact}): ${v.nodes.map((n) => `${n.target.join(" ")} ${n.summary}`).join(" ; ")}`,
    )
    .join(" || ")
    .slice(0, 600);
}

async function runAxe(page, surface, themeLabel, vpLabel) {
  const violations = await axeViolations(page);
  check(
    `axe 0 violations: ${surface} — ${themeLabel} @${vpLabel}`,
    violations.length === 0,
    violations.length ? formatViolations(violations) : "0 violations",
  );
}

const dbPath = freshDbPath("a11y");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
const browser = await launchBrowser();
let failed = false;
try {
  const employerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const candidateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const employerPage = await signIn(employerContext, "employer");
  const candidatePage = await signIn(candidateContext, "candidate");

  // ---- Post a job: fill step 1 and get a valid step 2 ----------------------
  await gotoReady(employerPage, `${BASE_URL}/employer/post`);
  await employerPage.evaluate(() =>
    window.localStorage.removeItem("nirbandha:employer-post-draft-v1"),
  );
  await employerPage.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(employerPage);
  await employerPage.waitForSelector("#post-title", { timeout: 20_000 });
  await employerPage.fill("#post-title", "Accessibility Tester");
  await employerPage.fill(
    "#post-description",
    "Test the Nirbandha application and job flows with a keyboard and a screen reader, and document every barrier you find.",
  );
  await employerPage.fill("#post-skills", "Manual testing, Screen readers, Keyboard testing");
  await employerPage.fill("#post-city", "Pune");
  await employerPage.selectOption("#post-work-mode", "On-site");
  await employerPage.getByRole("button", { name: /Next: Accessibility/i }).click();
  await employerPage.waitForSelector('[data-need-row="keyboard_friendly"]', { timeout: 15_000 });

  for (const vp of VIEWPORTS) {
    await setViewport(employerPage, vp.width, vp.height);
    for (const t of THEMES) {
      await applyTheme(employerPage, t.theme, t.highContrast);
      await employerPage.waitForSelector("#post-title", { timeout: 15_000 });
      if (!(await employerPage.locator('[data-need-row="keyboard_friendly"]').count())) {
        await employerPage.getByRole("button", { name: /Next: Accessibility/i }).click();
        await employerPage.waitForSelector('[data-need-row="keyboard_friendly"]', {
          timeout: 10_000,
        });
      }
      await runAxe(employerPage, "employer post a job", t.label, vp.label);
    }
  }

  // ---- Employer inbox: list and detail -------------------------------------
  await setViewport(employerPage, 1440, 900);
  await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
  await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });

  for (const vp of VIEWPORTS) {
    await setViewport(employerPage, vp.width, vp.height);
    for (const t of THEMES) {
      await applyTheme(employerPage, t.theme, t.highContrast);
      await employerPage.waitForSelector("[data-inbox-item]", { timeout: 15_000 });
      await runAxe(employerPage, "employer inbox (list)", t.label, vp.label);
      // Open the first question so the detail panel renders.
      await employerPage.locator("[data-inbox-item]").first().click();
      await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
      await runAxe(employerPage, "employer inbox (detail)", t.label, vp.label);
    }
  }

  // ---- Candidate public Q&A on the seeded job ------------------------------
  await setViewport(candidatePage, 1440, 900);
  for (const vp of VIEWPORTS) {
    await setViewport(candidatePage, vp.width, vp.height);
    for (const t of THEMES) {
      if (candidatePage.url().startsWith(DEMO_JOB_URL)) {
        await applyTheme(candidatePage, t.theme, t.highContrast);
      } else {
        await applyTheme(candidatePage, t.theme, t.highContrast);
        await gotoReady(candidatePage, DEMO_JOB_URL);
      }
      await candidatePage.waitForSelector("#questions", { timeout: 15_000 });
      await candidatePage.waitForSelector('[data-question-card="loop-q-keyboard"]', {
        timeout: 15_000,
      });
      await runAxe(candidatePage, "candidate Q&A", t.label, vp.label);
    }
  }
} catch (err) {
  failed = true;
  console.error("A11Y CRASH:", err);
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}

const failures = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failures.length}/${results.length} checks passed`);
if (failed || failures.length) process.exit(1);
