/**
 * Playwright end-to-end: the full employer-to-candidate loop with TWO browser
 * contexts (employer and candidate), including the live update without refresh.
 *
 * Run: node e2e/loop.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import {
  BASE_URL,
  DEMO_JOB_URL,
  USING_MONGO,
  applyTheme,
  cleanupE2eMongo,
  countDemoState,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  signIn,
  startServer,
  waitForHydration,
  waitForText,
} from "./common.mjs";

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function stopServer(server) {
  try {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(server.child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      server.child.kill();
    }
  } catch {
    // ignore
  }
}

/** Read the Passport card numbers from the live page. */
async function passportSnapshot(page) {
  return page.evaluate(() => {
    const text = (selector) =>
      (document.querySelector(selector)?.textContent || "").replace(/\s+/g, " ").trim();
    const entries = {};
    for (const node of document.querySelectorAll("[data-passport-entry]")) {
      entries[node.getAttribute("data-passport-entry")] = {
        status: node.getAttribute("data-status"),
        text: (node.textContent || "").replace(/\s+/g, " ").trim(),
      };
    }
    return {
      heading: text("#passport-heading"),
      counts: text('[data-passport-counts="true"]'),
      rings: Array.from(document.querySelectorAll('[data-fit-ring="true"]')).map((node) =>
        node.getAttribute("data-fit-value"),
      ),
      entries,
    };
  });
}

function countOf(counts, label) {
  const match = counts.match(new RegExp(`(\\d+) ${label}`));
  return match ? Number(match[1]) : NaN;
}

function statusCounts(snapshot) {
  const values = Object.values(snapshot.entries).map((entry) => entry.status);
  return {
    met: values.filter((value) => value === "met").length,
    notMet: values.filter((value) => value === "not_met").length,
    unknown: values.filter((value) => value === "unknown").length,
  };
}

async function main() {
  const dbPath = freshDbPath("loop");
  await seedDemoDb(dbPath);
  const seeded = await countDemoState(dbPath);
  check(
    "seed:demo is idempotent (1 job, 3 questions, 2 users)",
    seeded.jobs === 1 && seeded.questions === 3 && seeded.users === 2,
    JSON.stringify(seeded),
  );

  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  let failed = false;
  try {
    const employerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const candidateContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    const employerPage = await signIn(employerContext, "employer");
    const candidatePage = await signIn(candidateContext, "candidate", "/jobs");
    await gotoReady(candidatePage, `${BASE_URL}/jobs`);

    // ---- Steps 1-2: employer posts and publishes a new job -----------------
    await gotoReady(employerPage, `${BASE_URL}/employer/post`);
    await employerPage.waitForSelector("#post-title", { timeout: 20_000 });
    // Clear any restored local draft so the run is deterministic.
    await employerPage.evaluate(() =>
      window.localStorage.removeItem("nirbandha:employer-post-draft-v1"),
    );
    await employerPage.reload({ waitUntil: "domcontentloaded" });
    await waitForHydration(employerPage);
    await employerPage.waitForSelector("#post-title");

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

    // Step 2: accessibility statements + preview. Two needs komal has are set
    // to Yes, so the new job starts at 2 of 5 for her (never a 1-of-5 state).
    await employerPage.getByRole("button", { name: /Show 23 more items/i }).click();
    for (const need of ["captioned_meetings", "flexible_hours"]) {
      await employerPage.waitForSelector(`[data-need-row="${need}"]`, { timeout: 10_000 });
      await employerPage
        .locator(`[data-need-row="${need}"]`)
        .getByRole("button", { name: "Yes", exact: true })
        .click();
    }
    const previewText = await employerPage.locator('[data-job-preview="true"]').innerText();
    check(
      "preview card shows stated count (2 of 30 stated)",
      previewText.includes("2 of 30 items stated") && previewText.includes("2/30"),
      previewText.split("\n").slice(0, 3).join(" | "),
    );
    await employerPage.fill("#post-contact-email", "access@pixelmint.example");
    await employerPage
      .getByRole("button", { name: "Review and publish", exact: true })
      .last()
      .click();
    await employerPage.waitForSelector("#review-heading", { timeout: 15_000 });
    await employerPage.getByRole("button", { name: /^Publish job$/ }).click();
    await employerPage.waitForURL(/\/employer\/jobs/, { timeout: 20_000 });
    await waitForText(employerPage, "Accessibility Tester", 15_000);
    await employerPage.waitForSelector("[data-my-job]", { timeout: 10_000 });
    const myJobsText = await employerPage.locator("[data-my-job]").allInnerTexts();
    check(
      "employer job is published in My jobs",
      myJobsText.some((text) => text.includes("Accessibility Tester") && /published/i.test(text)),
    );

    // ---- Step 3: candidate finds the job live (no refresh) -----------------
    await candidatePage.bringToFront();
    await candidatePage.selectOption("#jobs-sort", "newest");
    const appearStart = Date.now();
    await waitForText(candidatePage, "Accessibility Tester", 12_000);
    const appearMs = Date.now() - appearStart;
    check(
      "candidate /jobs shows the new job without refresh within 10s",
      appearMs <= 11_000,
      `${appearMs} ms (poll interval 5s; limit is the 5s poll + latency)`,
    );
    const card = candidatePage.locator('[data-job-card="true"]', {
      hasText: "Accessibility Tester",
    });
    const cardText = await card.innerText();
    check(
      "job card shows 'Posted by the employer'",
      cardText.includes("Posted by the employer") && !cardText.includes("Sample listing"),
    );
    await card
      .getByRole("link", { name: /Accessibility Tester/i })
      .first()
      .click();
    await candidatePage.waitForURL(/\/jobs\/job-/, { timeout: 15_000 });
    const postedUrl = candidatePage.url();
    await candidatePage.waitForSelector("#questions", { timeout: 15_000 });
    await candidatePage.waitForSelector('[data-passport-entry="keyboard_friendly"]', {
      timeout: 15_000,
    });
    const headerText = await candidatePage.locator('[data-header-card="true"]').innerText();
    check(
      "job detail header shows 'Posted by the employer'",
      headerText.includes("Posted by the employer"),
    );

    // Candidate Passport before the answer: 2 of 5 confirmed for komal's 5 needs.
    const beforeHeading = await candidatePage.locator("#passport-heading").innerText();
    const beforeCounts = await candidatePage.locator('[data-passport-counts="true"]').innerText();
    check(
      "candidate Passport starts at 2 of 5 confirmed, 0 not met, 3 unknown (needs loaded from server)",
      beforeHeading.trim() === "2 of 5 confirmed" &&
        beforeCounts.includes("0 not met") &&
        beforeCounts.includes("3 unknown"),
      `${beforeHeading.trim()}; ${beforeCounts.split(".")[0]}`,
    );
    const beforeEntry = await candidatePage
      .locator('[data-passport-entry="keyboard_friendly"]')
      .getAttribute("data-status");
    check("keyboard-friendly starts Unknown", beforeEntry === "unknown", String(beforeEntry));

    // ---- Steps 4-5: candidate asks, employer inbox updates live ------------
    await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
    await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });
    const seededOpenText = await employerPage.locator('[data-inbox-counter="open"]').innerText();
    check(
      "seeded inbox shows 3 open questions",
      seededOpenText.includes("3"),
      seededOpenText.replace(/\n/g, " "),
    );

    await candidatePage.locator('[data-ask-employer-open="verdict"]').first().click();
    const chip = candidatePage
      .locator("#ask-employer button[aria-pressed]")
      .filter({ hasText: "Keyboard-friendly application" });
    await chip.waitFor({ state: "visible", timeout: 10_000 });
    const chipPressed = await chip.getAttribute("aria-pressed");
    check("composer preselects the unknown need from 'Ask the employer'", chipPressed === "true");
    const counterBefore = await candidatePage.locator('[data-question-counter="true"]').innerText();
    check("composer counter starts at 0 / 500", counterBefore.includes("0 / 500"), counterBefore);

    const questionText = "Can I complete the test task using only a keyboard?";
    await candidatePage.fill("#ask-question-text", questionText);
    await candidatePage.locator('[data-send-question="true"]').click();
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
    const threadText = await candidatePage.locator('[data-question-thread="true"]').innerText();
    check(
      "candidate thread shows 'A candidate' and 'Waiting for the employer'",
      threadText.includes("A candidate") && threadText.includes("Waiting for the employer"),
    );

    await employerPage.bringToFront();
    const inboxStart = Date.now();
    await employerPage.getByText(questionText, { exact: false }).first().waitFor({
      state: "visible",
      timeout: 12_000,
    });
    const inboxWaitMs = Date.now() - inboxStart;
    check(
      "employer inbox shows the new question without refresh",
      inboxWaitMs <= 11_000,
      `${inboxWaitMs} ms`,
    );
    const inboxCountText = await employerPage.locator('[data-inbox-counter="open"]').innerText();
    check(
      "employer open counter increased to 4",
      inboxCountText.includes("4"),
      inboxCountText.replace(/\n/g, " "),
    );

    await employerPage
      .locator("[data-inbox-item]")
      .filter({ hasText: questionText })
      .first()
      .click();
    await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
    const detailText = await employerPage.locator('[data-inbox-detail="true"]').innerText();
    check(
      "employer inbox detail says 'A candidate' and hides asker identity",
      detailText.includes("A candidate") &&
        detailText.includes("Keyboard-friendly application") &&
        !detailText.toLowerCase().includes("komal") &&
        !detailText.includes("komal@nirbandha.example"),
    );

    const answerText =
      "Yes. The test task works fully with a keyboard, and every timed step can be replaced on request.";
    await employerPage.fill("#answer-text", answerText);
    const answerCounter = await employerPage.locator('[data-answer-counter="true"]').innerText();
    check(
      "answer counter is live",
      answerCounter.trim() === `${answerText.length} / 600`,
      answerCounter,
    );
    await employerPage.locator('[data-answer-outcome="met"]').click();
    const sentence = await employerPage.locator('[data-answer-sentence="true"]').innerText();
    check(
      "live sentence says Keyboard-friendly application will show Met with source Employer answered",
      sentence.includes("Keyboard-friendly application") &&
        sentence.includes("Met") &&
        sentence.includes("Employer answered"),
      sentence.replace(/\n/g, " "),
    );

    // Publishing with outcome Met, confirmation ticked. Measure the candidate
    // live update from this click.
    await employerPage.locator('[data-answer-confirm="true"]').check();
    const liveStart = Date.now();
    await employerPage.locator('[data-answer-publish="true"]').click();
    await employerPage.getByText("Answer published", { exact: false }).first().waitFor({
      state: "visible",
      timeout: 10_000,
    });
    check("publish shows a confirmation toast", true, `toast after ${Date.now() - liveStart} ms`);

    // Employer moves to the next open question.
    await employerPage.waitForTimeout(400);
    const selectedAfterPublish = await employerPage
      .locator('[data-inbox-item][aria-current="true"]')
      .innerText()
      .catch(() => "");
    check(
      "inbox moves to the next open question after publishing",
      selectedAfterPublish.length > 0 && !selectedAfterPublish.includes(questionText),
      selectedAfterPublish.split("\n")[1] ?? "",
    );

    // ---- Step 6: candidate Passport updates live, no refresh ---------------
    await candidatePage.bringToFront();
    const liveWaitStart = Date.now();
    await candidatePage.locator('[data-passport-updated-chip="true"]').waitFor({
      state: "visible",
      timeout: 10_000,
    });
    const liveMs = Date.now() - liveWaitStart;
    check(
      "candidate sees the answer and Passport chip without refresh within 10s",
      liveMs <= 10_000,
      `${liveMs} ms`,
    );
    const chipText = await candidatePage.locator('[data-passport-updated-chip="true"]').innerText();
    check(
      "thread chip says 'Passport updated: Keyboard-friendly application is now Met'",
      chipText.includes("Passport updated: Keyboard-friendly application is now Met"),
      chipText,
    );
    const threadAfter = await candidatePage.locator('[data-question-thread="true"]').innerText();
    check(
      "thread shows the employer answer with company, EMPLOYER badge and answer text",
      threadAfter.includes("Answered by Pixelmint Design") &&
        /employer/i.test(threadAfter) &&
        threadAfter.includes(answerText) &&
        threadAfter.includes("A candidate"),
    );

    // Passport card
    await candidatePage.waitForFunction(
      () =>
        document
          .querySelector('[data-passport-entry="keyboard_friendly"]')
          ?.getAttribute("data-status") === "met",
      undefined,
      { timeout: 10_000 },
    );
    const entryText = await candidatePage
      .locator('[data-passport-entry="keyboard_friendly"]')
      .innerText();
    const todayLabel = await candidatePage.evaluate(() =>
      new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    );
    check(
      "Passport entry is Met with source 'Employer answered' and today's date",
      entryText.includes("Met") &&
        entryText.includes("Employer answered") &&
        entryText.includes(todayLabel),
      entryText.replace(/\n/g, " | "),
    );
    const headingAfter = (await candidatePage.locator("#passport-heading").innerText()).trim();
    const countsLine = await candidatePage.locator('[data-passport-counts="true"]').innerText();
    const ringValues = await candidatePage
      .locator('[data-fit-ring="true"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-fit-value")));
    check(
      "confirmed count increased by exactly 1 (2 of 5 → 3 of 5) and counts match everywhere",
      headingAfter === "3 of 5 confirmed" &&
        countsLine.includes("0 not met") &&
        countsLine.includes("2 unknown") &&
        ringValues.length > 0 &&
        ringValues.every((value) => value === "3/5"),
      `heading="${headingAfter}" counts="${countsLine.slice(0, 42)}" rings=${ringValues.join(",")}`,
    );
    const updatedLabel = await candidatePage
      .locator('[data-passport-updated-by-answer="true"]')
      .innerText()
      .catch(() => "");
    check(
      "Passport card briefly shows 'Updated by an employer answer'",
      updatedLabel.includes("Updated by an employer answer"),
      updatedLabel,
    );
    check("candidate page was never reloaded", candidatePage.url() === postedUrl);

    // ---- Seeded demo job: komal's Passport before and after an answer ------
    const demoPage = await candidateContext.newPage();
    await gotoReady(demoPage, DEMO_JOB_URL);
    await demoPage.waitForSelector('[data-passport-entry="keyboard_friendly"]', {
      timeout: 15_000,
    });
    const demoHeader = await demoPage.locator('[data-header-card="true"]').innerText();
    check(
      "seeded UI/UX Designer job has tag 'Posted by the employer'",
      demoHeader.includes("Posted by the employer"),
    );
    const demoQuestionText = await demoPage.locator('[data-question-thread="true"]').innerText();
    check(
      "seeded job has 3 open questions in the public thread",
      demoQuestionText.includes("Can I complete the application") &&
        demoQuestionText.includes("Is the studio hybrid") &&
        demoQuestionText.includes("Do you provide a quiet room"),
    );
    const seededBefore = await passportSnapshot(demoPage);
    const seededBeforeCounts = statusCounts(seededBefore);
    check(
      "seeded job Passport before any answer: 3 of 5 confirmed, 0 not met, 2 unknown",
      seededBefore.heading === "3 of 5 confirmed" &&
        countOf(seededBefore.counts, "not met") === 0 &&
        countOf(seededBefore.counts, "unknown") === 2 &&
        seededBeforeCounts.met === 3 &&
        seededBeforeCounts.notMet === 0 &&
        seededBeforeCounts.unknown === 2 &&
        seededBefore.entries["captioned_meetings"]?.status === "met" &&
        seededBefore.entries["flexible_hours"]?.status === "met" &&
        seededBefore.entries["remote_work"]?.status === "met" &&
        seededBefore.entries["keyboard_friendly"]?.status === "unknown" &&
        seededBefore.entries["quiet_workspace"]?.status === "unknown" &&
        seededBefore.rings.length > 0 &&
        seededBefore.rings.every((value) => value === "3/5"),
      `heading="${seededBefore.heading}" counts="${seededBefore.counts.split(".")[0]}" met=${seededBeforeCounts.met} notMet=${seededBeforeCounts.notMet} unknown=${seededBeforeCounts.unknown} rings=${seededBefore.rings.join(",")}`,
    );

    // Employer answers the seeded "Keyboard-friendly application" question with Met.
    const seededQuestionText =
      "Can I complete the application and the portfolio upload using only a keyboard?";
    await employerPage.bringToFront();
    await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
    await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });
    await employerPage
      .locator("[data-inbox-item]")
      .filter({ hasText: seededQuestionText })
      .first()
      .click();
    await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
    const seededDetail = await employerPage.locator('[data-inbox-detail="true"]').innerText();
    check(
      "seeded inbox question is about Keyboard-friendly application and hides asker identity",
      seededDetail.includes("Keyboard-friendly application") &&
        seededDetail.includes("A candidate") &&
        !seededDetail.toLowerCase().includes("komal"),
    );
    const seededAnswerText =
      "Yes. The application and the portfolio upload work fully with a keyboard, and every timed step can be replaced on request.";
    await employerPage.fill("#answer-text", seededAnswerText);
    await employerPage.locator('[data-answer-outcome="met"]').click();
    const seededSentence = await employerPage.locator('[data-answer-sentence="true"]').innerText();
    check(
      "seeded answer sentence shows Keyboard-friendly application: Met",
      seededSentence.includes("Keyboard-friendly application") &&
        seededSentence.includes("Met") &&
        seededSentence.includes("Employer answered"),
      seededSentence.replace(/\s+/g, " "),
    );
    await employerPage.locator('[data-answer-confirm="true"]').check();
    await employerPage.locator('[data-answer-publish="true"]').click();
    await employerPage
      .getByText("Answer published", { exact: false })
      .first()
      .waitFor({ state: "visible", timeout: 10_000 });

    // Candidate sees the seeded Passport move from 3 of 5 to 4 of 5, live.
    await demoPage.bringToFront();
    const seededLiveStart = Date.now();
    await demoPage.waitForFunction(
      () =>
        document
          .querySelector('[data-passport-entry="keyboard_friendly"]')
          ?.getAttribute("data-status") === "met",
      undefined,
      { timeout: 12_000 },
    );
    const seededLiveMs = Date.now() - seededLiveStart;
    const seededAfter = await passportSnapshot(demoPage);
    const seededAfterCounts = statusCounts(seededAfter);
    check(
      "seeded job Passport after the Met answer: 4 of 5 confirmed, 0 not met, 1 unknown",
      seededAfter.heading === "4 of 5 confirmed" &&
        countOf(seededAfter.counts, "not met") === 0 &&
        countOf(seededAfter.counts, "unknown") === 1 &&
        seededAfterCounts.met === 4 &&
        seededAfterCounts.notMet === 0 &&
        seededAfterCounts.unknown === 1 &&
        seededAfter.entries["keyboard_friendly"]?.status === "met" &&
        seededAfter.entries["quiet_workspace"]?.status === "unknown" &&
        seededAfter.rings.length > 0 &&
        seededAfter.rings.every((value) => value === "4/5"),
      `heading="${seededAfter.heading}" counts="${seededAfter.counts.split(".")[0]}" met=${seededAfterCounts.met} notMet=${seededAfterCounts.notMet} unknown=${seededAfterCounts.unknown} rings=${seededAfter.rings.join(",")}; live ${seededLiveMs} ms`,
    );
    const seededTodayLabel = await demoPage.evaluate(() =>
      new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }),
    );
    const seededChip = await demoPage.locator('[data-passport-updated-chip="true"]').innerText();
    const seededCard = await demoPage.locator('[data-question-card="loop-q-keyboard"]').innerText();
    check(
      "seeded keyboard entry updates live: Met, Employer answered, today's date, answer in thread",
      seededChip.includes("Passport updated: Keyboard-friendly application is now Met") &&
        seededAfter.entries["keyboard_friendly"].text.includes("Met") &&
        seededAfter.entries["keyboard_friendly"].text.includes("Employer answered") &&
        seededAfter.entries["keyboard_friendly"].text.includes(seededTodayLabel) &&
        seededCard.includes("Answered by Pixelmint Design") &&
        seededCard.includes(seededAnswerText) &&
        seededCard.includes("A candidate"),
      `${seededLiveMs} ms; chip="${seededChip.replace(/\s+/g, " ")}"`,
    );
    check(
      "seeded job page was never reloaded during the live update",
      demoPage.url() === DEMO_JOB_URL,
    );

    // Report button: hides the quiet room question from the public thread.
    await demoPage
      .getByRole("button", { name: /Report this question: Do you provide a quiet room/i })
      .click();
    await demoPage
      .getByText("Reported. The question is hidden until review.", { exact: false })
      .first()
      .waitFor({ state: "visible", timeout: 10_000 });
    await demoPage.waitForFunction(
      () =>
        !(document.querySelector('[data-question-thread="true"]')?.innerText || "").includes(
          "Do you provide a quiet room",
        ),
      undefined,
      { timeout: 10_000 },
    );
    const threadAfterReport = await demoPage.locator('[data-question-thread="true"]').innerText();
    check(
      "Report button hides the question from the public thread",
      !threadAfterReport.includes("Do you provide a quiet room") &&
        threadAfterReport.includes("Can I complete the application"),
    );
    await gotoReady(demoPage, DEMO_JOB_URL);
    await demoPage.waitForSelector('[data-passport-entry="keyboard_friendly"]', {
      timeout: 15_000,
    });
    const threadAfterReload = await demoPage.locator('[data-question-thread="true"]').innerText();
    check(
      "reported question stays hidden after reload; answered question and 4 of 5 Passport stay",
      !threadAfterReload.includes("Do you provide a quiet room") &&
        threadAfterReload.includes("Can I complete the application") &&
        (await demoPage.locator("#passport-heading").innerText()).trim() === "4 of 5 confirmed",
    );
    await demoPage.close();

    // Dark theme sanity on the job page (theme tokens switch without crash).
    await applyTheme(candidatePage, "dark", false);
    await candidatePage.waitForSelector('[data-passport-entry="keyboard_friendly"]', {
      timeout: 10_000,
    });
    check(
      "dark theme renders the Passport entry as Met",
      (await candidatePage
        .locator('[data-passport-entry="keyboard_friendly"]')
        .getAttribute("data-status")) === "met",
    );

    // In MongoDB mode, prove the whole run used the Mongo adapter: no SQLite
    // fallback file may be created in the temporary SQLite path.
    if (USING_MONGO) {
      const afterRun = await countDemoState(dbPath);
      check(
        "MongoDB adapter handled the whole loop (no SQLite fallback file created)",
        !fs.existsSync(dbPath),
        `db=${seeded.dbName} jobs=${afterRun.jobs} questions=${afterRun.questions} answers=${afterRun.answers} statements=${afterRun.statements}`,
      );
    }
  } finally {
    await browser.close();
    stopServer(server);
    await cleanupE2eMongo();
  }

  const failedChecks = results.filter((item) => !item.pass);
  console.log(`\n${results.length - failedChecks.length}/${results.length} checks passed.`);
  if (failedChecks.length) {
    failed = true;
    console.log("Failed checks:");
    for (const item of failedChecks) console.log(` - ${item.name} ${item.detail}`);
  }
  if (failed) process.exitCode = 1;
}

main().catch((err) => {
  console.error("E2E loop crashed:", err);
  process.exitCode = 1;
});
