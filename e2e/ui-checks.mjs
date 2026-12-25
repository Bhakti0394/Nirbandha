// Layout, target-size and mobile checks for the employer loop surfaces.
import {
  BASE_URL,
  DEMO_JOB_URL,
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

async function auditTargets(page, label) {
  const failures = await page.evaluate(() => {
    const selector = [
      "main button",
      "main a[href]",
      "main select",
      "main textarea",
      "main input:not([type='checkbox']):not([type='radio']):not([type='hidden'])",
      "main [role='button']",
      "main [role='tab']",
    ].join(",");
    const out = [];
    for (const el of Array.from(document.querySelectorAll(selector))) {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (rect.width === 0 || rect.height === 0 || style.visibility === "hidden") continue;
      if (el.closest("[aria-hidden='true']")) continue;
      if (el.closest(".sr-only")) continue;
      if (rect.height < 47.5 || rect.width < 47.5) {
        out.push({
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || el.getAttribute("aria-label") || el.id || "")
            .trim()
            .slice(0, 40),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        });
      }
    }
    // Checkbox and radio inputs are small by design; their label is the target.
    return out;
  });
  check(
    `48px targets: ${label}`,
    failures.length === 0,
    failures.length
      ? `${failures.length} small: ${failures
          .slice(0, 6)
          .map((f) => `${f.tag} "${f.text}" ${f.w}x${f.h}`)
          .join(" | ")}`
      : "all visible targets >= 48px",
  );
}

async function noHorizontalOverflow(page, label) {
  const data = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
  }));
  check(
    `no horizontal overflow: ${label}`,
    data.sw <= data.iw + 1,
    `scrollWidth=${data.sw} innerWidth=${data.iw}`,
  );
}

const dbPath = freshDbPath("ui");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
const browser = await launchBrowser();
let crashed = false;
try {
  const employerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const candidateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const employerPage = await signIn(employerContext, "employer");
  const candidatePage = await signIn(candidateContext, "candidate");

  // ---- Post a job -----------------------------------------------------------
  await gotoReady(employerPage, `${BASE_URL}/employer/post`);
  await employerPage.evaluate(() =>
    window.localStorage.removeItem("nirbandha:employer-post-draft-v1"),
  );
  await employerPage.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(employerPage);
  await employerPage.waitForSelector("#post-title", { timeout: 20_000 });
  await auditTargets(employerPage, "post job step 1 @1440");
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
  await auditTargets(employerPage, "post job step 2 @1440");
  await noHorizontalOverflow(employerPage, "post job step 2 @1440");
  const preview = employerPage.locator('[data-job-preview="true"]').first();
  check("post job preview card is shown @1440", await preview.isVisible());

  // Step 2 @390: preview stacks below the form, no overflow.
  await setViewport(employerPage, 390, 844);
  await employerPage.waitForTimeout(250);
  await noHorizontalOverflow(employerPage, "post job step 2 @390");
  const layout390 = await employerPage.evaluate(() => {
    const previewEl = document.querySelector('[data-job-preview="true"]');
    const formEl = document.querySelector('[data-need-row="keyboard_friendly"]');
    const p = previewEl?.getBoundingClientRect();
    const f = formEl?.getBoundingClientRect();
    return p && f
      ? { previewTop: p.top, formTop: f.top, previewW: p.width, vw: window.innerWidth }
      : null;
  });
  check(
    "post job @390: preview stacks below the form and fits the viewport",
    Boolean(
      layout390 && layout390.previewTop > layout390.formTop && layout390.previewW <= layout390.vw,
    ),
    JSON.stringify(layout390),
  );
  await auditTargets(employerPage, "post job step 2 @390");

  // ---- Inbox ---------------------------------------------------------------
  await setViewport(employerPage, 1440, 900);
  await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
  await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });
  await employerPage.locator("[data-inbox-item]").first().click();
  await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
  const inboxLayout = await employerPage.evaluate(() => {
    const list = document.querySelector('[data-inbox-list="true"]')?.getBoundingClientRect();
    const detail = document.querySelector('[data-inbox-detail="true"]')?.getBoundingClientRect();
    return list && detail
      ? { listW: list.width, listH: list.height, detailW: detail.width, detailH: detail.height }
      : null;
  });
  check(
    "inbox @1440: left list is 520px and the detail panel is beside it",
    Boolean(
      inboxLayout &&
      Math.abs(inboxLayout.listW - 520) <= 2 &&
      inboxLayout.detailW > 400 &&
      inboxLayout.detailH > 100,
    ),
    JSON.stringify(inboxLayout),
  );
  await noHorizontalOverflow(employerPage, "inbox @1440");
  await auditTargets(employerPage, "inbox @1440");

  await setViewport(employerPage, 390, 844);
  await employerPage.waitForTimeout(250);
  await noHorizontalOverflow(employerPage, "inbox @390");
  // At 390 only one pane is visible at a time.
  const mobileInbox = await employerPage.evaluate(() => {
    const detail = document.querySelector('[data-inbox-detail="true"]');
    const list = document.querySelector('[data-inbox-list="true"]');
    return {
      detailVisible: Boolean(detail && detail.getBoundingClientRect().height > 0),
      listVisible: Boolean(list && list.getBoundingClientRect().height > 0),
    };
  });
  check(
    "inbox @390: detail replaces the list, Back button returns to the list",
    !mobileInbox.listVisible && mobileInbox.detailVisible,
    JSON.stringify(mobileInbox),
  );
  await auditTargets(employerPage, "inbox detail @390");
  const backBtn = employerPage.getByRole("button", { name: /Back to questions/i });
  check("inbox @390: 'Back to questions' is visible", await backBtn.isVisible());
  await backBtn.click();
  await employerPage.waitForTimeout(300);
  const afterBack = await employerPage.evaluate(() => {
    const detail = document.querySelector('[data-inbox-detail="true"]');
    const list = document.querySelector('[data-inbox-list="true"]');
    return {
      detailVisible: Boolean(detail && detail.getBoundingClientRect().height > 0),
      listVisible: Boolean(list && list.getBoundingClientRect().height > 0),
    };
  });
  check(
    "inbox @390: Back shows the list and hides the detail",
    afterBack.listVisible && !afterBack.detailVisible,
    JSON.stringify(afterBack),
  );

  // ---- Candidate job detail: sticky Passport, Q&A placement, widths --------
  await setViewport(candidatePage, 1440, 900);
  await gotoReady(candidatePage, DEMO_JOB_URL);
  await candidatePage.waitForSelector("#questions", { timeout: 20_000 });
  await candidatePage.waitForSelector('[data-passport-entry="keyboard_friendly"]', {
    timeout: 15_000,
  });
  const passportLayout = await candidatePage.evaluate(() => {
    const aside = document.querySelector('[data-passport-aside="true"]');
    if (!aside) return null;
    const rect = aside.getBoundingClientRect();
    const style = window.getComputedStyle(aside);
    return { width: rect.width, height: rect.height, position: style.position, top: style.top };
  });
  check(
    "job detail @1440: Passport aside is 380px wide and sticky",
    Boolean(
      passportLayout &&
      Math.abs(passportLayout.width - 380) <= 2 &&
      passportLayout.position === "sticky",
    ),
    JSON.stringify(passportLayout),
  );
  const order1440 = await candidatePage.evaluate(() => {
    const about = document.querySelector("#about-heading")?.closest("section");
    const questions = document.querySelector("#questions");
    if (!about || !questions) return null;
    return {
      after: Boolean(about.compareDocumentPosition(questions) & Node.DOCUMENT_POSITION_FOLLOWING),
      aboutTop: about.getBoundingClientRect().top,
      questionsTop: questions.getBoundingClientRect().top,
    };
  });
  check(
    "job detail @1440: public Q&A comes after About",
    Boolean(order1440 && order1440.after && order1440.questionsTop > order1440.aboutTop),
    JSON.stringify(order1440),
  );
  await noHorizontalOverflow(candidatePage, "job detail @1440");
  await auditTargets(candidatePage, "job detail Q&A @1440");

  await setViewport(candidatePage, 390, 844);
  await candidatePage.waitForTimeout(300);
  await noHorizontalOverflow(candidatePage, "job detail @390");
  const order390 = await candidatePage.evaluate(() => {
    const about = document.querySelector("#about-heading")?.closest("section");
    const questions = document.querySelector("#questions");
    if (!about || !questions) return null;
    return {
      aboutBottom: about.getBoundingClientRect().bottom,
      questionsTop: questions.getBoundingClientRect().top,
      qW: questions.getBoundingClientRect().width,
      vw: window.innerWidth,
    };
  });
  check(
    "job detail @390: Q&A stacks after About and fits the viewport",
    Boolean(
      order390 && order390.questionsTop >= order390.aboutBottom - 1 && order390.qW <= order390.vw,
    ),
    JSON.stringify(order390),
  );
  await auditTargets(candidatePage, "job detail Q&A @390");

  // Jobs list at 390.
  await gotoReady(candidatePage, `${BASE_URL}/jobs`);
  await candidatePage.waitForSelector('[data-job-card="true"]', { timeout: 15_000 });
  await noHorizontalOverflow(candidatePage, "jobs list @390");
} catch (err) {
  crashed = true;
  console.error("UI CHECKS CRASH:", err);
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}

const failures = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failures.length}/${results.length} checks passed`);
if (crashed || failures.length) process.exit(1);
