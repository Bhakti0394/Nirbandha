// Keyboard-only run of the full loop: ask, answer, live Passport update.
import {
  BASE_URL,
  DEMO_JOB_URL,
  cleanupE2eMongo,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  signIn,
  startServer,
  stopServer,
} from "./common.mjs";

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function tabUntil(page, predicateSource, arg, maxPresses = 260) {
  for (let i = 1; i <= maxPresses; i += 1) {
    await page.keyboard.press("Tab");
    const hit = await page.evaluate(
      ({ source, arg }) => {
        const el = document.activeElement;
        if (!el) return false;
        const fn = new Function("el", "arg", `return (${source})(el, arg);`);
        return Boolean(fn(el, arg));
      },
      { source: predicateSource, arg: arg ?? null },
    );
    if (hit) return i;
  }
  throw new Error(`Tab limit ${maxPresses} reached looking for: ${predicateSource}`);
}

async function activeFocusRing(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return null;
    const style = window.getComputedStyle(el);
    return {
      tag: el.tagName.toLowerCase(),
      text: (el.textContent || "").trim().slice(0, 40),
      boxShadow: style.boxShadow,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
    };
  });
}

const dbPath = freshDbPath("keyboard");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
const browser = await launchBrowser();
let crashed = false;
try {
  const employerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const candidateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const employerPage = await signIn(employerContext, "employer");
  const candidatePage = await signIn(candidateContext, "candidate");

  // ---- Candidate asks with the keyboard only -------------------------------
  await gotoReady(candidatePage, DEMO_JOB_URL);
  await candidatePage.waitForSelector("#questions", { timeout: 20_000 });
  await candidatePage.waitForSelector('[data-passport-entry="quiet_workspace"]', {
    timeout: 15_000,
  });
  // Focus starts at the top of the document.
  await candidatePage.evaluate(() => {
    window.scrollTo(0, 0);
    (document.activeElement && document.activeElement.blur && document.activeElement.blur()) ||
      null;
  });

  const askTabs = await tabUntil(
    candidatePage,
    "(el) => el.matches('[data-ask-employer-open=\"verdict\"]')",
  );
  const ring = await activeFocusRing(candidatePage);
  const ringVisible =
    Boolean(ring) &&
    ((ring.boxShadow && ring.boxShadow !== "none") ||
      (ring.outlineStyle !== "none" && parseFloat(ring.outlineWidth) > 0) ||
      ring.tag === "button");
  check(
    "focus ring is visible on the focused 'Ask the employer' control",
    Boolean(ring && ring.boxShadow !== "none") || Boolean(ring && ring.outlineStyle !== "none"),
    `tabs=${askTabs} ${JSON.stringify(ring)}`,
  );
  void ringVisible;
  await candidatePage.keyboard.press("Enter");
  await candidatePage.waitForTimeout(250);

  const preselected = await candidatePage.evaluate(() => {
    const chip = document.querySelector('#ask-employer button[aria-pressed="true"]');
    return chip ? (chip.textContent || "").trim() : "";
  });
  check(
    "Enter on 'Ask the employer' opens the composer with the need preselected",
    preselected.length > 0,
    preselected,
  );

  // Pick "Quiet workspace" with Space, type, and send with Enter.
  await tabUntil(
    candidatePage,
    "(el) => el.matches('#ask-employer button[aria-pressed]') && /quiet workspace/i.test(el.textContent || '')",
  );
  await candidatePage.keyboard.press("Space");
  await tabUntil(candidatePage, "(el) => el.matches('#ask-question-text')");
  const questionText = "Can I use a quiet room for calls? (keyboard test)";
  await candidatePage.keyboard.type(questionText);
  await tabUntil(candidatePage, "(el) => el.matches('[data-send-question=\"true\"]')");
  await candidatePage.keyboard.press("Enter");
  await candidatePage.waitForFunction(
    (t) => {
      const el = document.querySelector('[data-question-thread="true"]');
      return Boolean(
        el && el.innerText.includes(t) && el.innerText.includes("Waiting for the employer"),
      );
    },
    questionText,
    { timeout: 10_000 },
  );
  const sentCard = await candidatePage.evaluate((t) => {
    const cards = Array.from(document.querySelectorAll("[data-question-card]"));
    const card = cards.find((node) => (node.textContent || "").includes(t));
    return card ? (card.textContent || "").replace(/\s+/g, " ").slice(0, 160) : "";
  }, questionText);
  check(
    "keyboard-only question is sent and shown as 'A candidate · Waiting for the employer'",
    sentCard.includes("A candidate") && sentCard.includes("Waiting for the employer"),
    sentCard,
  );

  // ---- Employer answers with the keyboard only -----------------------------
  await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
  await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });
  await employerPage.evaluate(() => {
    (document.activeElement && document.activeElement.blur && document.activeElement.blur()) ||
      null;
  });
  const inboxTabs = await tabUntil(
    employerPage,
    "(el) => el.matches('[data-inbox-item]') && /quiet room/i.test(el.textContent || '') && (el.textContent || '').includes(arg)",
    questionText,
  );
  await employerPage.keyboard.press("Enter");
  await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
  const detail = await employerPage.locator('[data-inbox-detail="true"]').innerText();
  check(
    "Enter on the inbox item opens the question, still without asker identity",
    detail.includes(questionText) && !detail.toLowerCase().includes("komal"),
    `tabs=${inboxTabs}`,
  );

  await tabUntil(employerPage, "(el) => el.matches('#answer-text')");
  const answerText =
    "Yes. A bookable quiet room is next to the studio, and calls can be taken there.";
  await employerPage.keyboard.type(answerText);
  await tabUntil(employerPage, "(el) => el.matches('[data-answer-outcome=\"met\"]')");
  await employerPage.keyboard.press("Enter");
  const sentence = await employerPage.locator('[data-answer-sentence="true"]').innerText();
  check(
    "Space/Enter selects outcome Met and the live sentence updates",
    sentence.includes("Quiet workspace") && sentence.includes("Met"),
    sentence.replace(/\s+/g, " ").slice(0, 120),
  );
  await tabUntil(employerPage, "(el) => el.matches('[data-answer-confirm=\"true\"]')");
  await employerPage.keyboard.press("Space");
  const confirmed = await employerPage.locator('[data-answer-confirm="true"]').isChecked();
  check("Space ticks the confirmation checkbox", confirmed);
  await tabUntil(employerPage, "(el) => el.matches('[data-answer-publish=\"true\"]')");
  await employerPage.keyboard.press("Enter");
  await employerPage
    .getByText("Answer published", { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 10_000 });
  check("Enter on 'Publish answer' publishes the answer", true);

  // ---- Candidate sees the live update (no reload) --------------------------
  await candidatePage.bringToFront();
  const liveStart = Date.now();
  await candidatePage.waitForFunction(
    () =>
      document
        .querySelector('[data-passport-entry="quiet_workspace"]')
        ?.getAttribute("data-status") === "met",
    undefined,
    { timeout: 10_000 },
  );
  const liveMs = Date.now() - liveStart;
  const chipText = await candidatePage.locator('[data-passport-updated-chip="true"]').innerText();
  const heading = (await candidatePage.locator("#passport-heading").innerText()).trim();
  const entryText = await candidatePage
    .locator('[data-passport-entry="quiet_workspace"]')
    .innerText();
  check(
    "candidate Passport updates live to Quiet workspace: Met, 3 of 5 → 4 of 5 confirmed",
    chipText.includes("Quiet workspace") &&
      chipText.includes("Met") &&
      heading === "4 of 5 confirmed" &&
      entryText.includes("Employer answered"),
    `${liveMs} ms; chip="${chipText.replace(/\s+/g, " ")}"; heading="${heading}"`,
  );
  check(
    "keyboard-only run stayed on the same candidate URL (no reload)",
    candidatePage.url() === DEMO_JOB_URL,
  );
} catch (err) {
  crashed = true;
  console.error("KEYBOARD CRASH:", err);
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}

const failures = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failures.length}/${results.length} checks passed`);
if (crashed || failures.length) process.exit(1);
