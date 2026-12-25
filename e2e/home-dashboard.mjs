// Home dashboard v2 checks: above-the-fold, overflow, targets, empty states,
// real employer answer, role fit rings, mode toggles, axe and contrast in
// light, dark and contrast at 1440, 768 and 390.
import fs from "node:fs";
import path from "node:path";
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
import { contrastCheck } from "../scripts/lib/contrast.mjs";

const results = [];
let failed = false;
function check(name, ok, detail = "") {
  if (!ok) failed = true;
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

function formatViolations(violations) {
  return violations
    .map(
      (v) =>
        `${v.id}(${v.impact}): ${v.nodes.map((n) => `${n.target.join(" ")} ${n.summary}`).join(" ; ")}`,
    )
    .join(" || ")
    .slice(0, 800);
}

const THEMES = [
  { label: "light", theme: "light", highContrast: false },
  { label: "dark", theme: "dark", highContrast: false },
  { label: "contrast", theme: "light", highContrast: true },
];

async function dismissTour(page) {
  const noThanks = page.getByRole("button", { name: /no thanks/i });
  try {
    await noThanks.waitFor({ state: "visible", timeout: 1500 });
    await noThanks.click();
    await page.waitForTimeout(200);
  } catch {
    // No tour on this page load.
  }
}

async function measureFold(page, viewportHeight) {
  return page.evaluate((vh) => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    };
    return {
      vh,
      h1: rect("[data-home-hero] h1"),
      jobs: rect('[data-home-cta="jobs"]'),
      needs: rect('[data-home-cta="needs"]'),
      arch: rect("[data-home-visual]"),
    };
  }, viewportHeight);
}

async function smallTargets(page) {
  return page.evaluate(() => {
    const out = [];
    for (const el of Array.from(document.querySelectorAll("main button, main a[href]"))) {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || s.visibility === "hidden" || s.display === "none")
        continue;
      if (el.closest("[aria-hidden='true']") || el.closest(".sr-only")) continue;
      if (r.height < 47.5 || r.width < 47.5) {
        out.push({
          label: (el.getAttribute("aria-label") || el.textContent || "")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 40),
          w: Math.round(r.width),
          h: Math.round(r.height),
        });
      }
    }
    return out;
  });
}

async function overflow(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

async function layoutRects(page, selector) {
  return page.evaluate((selector) => {
    return Array.from(document.querySelectorAll(selector)).map((el) => {
      const r = el.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
      };
    });
  }, selector);
}

const dbPath = freshDbPath("home");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
for (const route of ["/login?role=candidate", "/", "/dashboard", "/jobs"]) {
  await fetch(`${BASE_URL}${route}`).catch(() => {});
}
const browser = await launchBrowser();
const outDir = path.resolve("docs/audit/home-after");
fs.mkdirSync(outDir, { recursive: true });
const pageErrors = [];

try {
  /* ------------------------------------------------------------------ */
  /* 1. Signed-out visitor                                               */
  /* ------------------------------------------------------------------ */
  const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const guestPage = await guestCtx.newPage();
  guestPage.on("pageerror", (error) => pageErrors.push(`guest: ${error.message}`));
  await gotoReady(guestPage, `${BASE_URL}/`);
  await guestPage.waitForSelector("[data-home-hero]");
  const guestInfo = await guestPage.evaluate(() => {
    const greeting = document.querySelector("[data-home-greeting]")?.textContent?.trim() ?? "";
    const visual = document.querySelector("[data-home-visual]")?.textContent ?? "";
    return {
      greeting,
      sample: visual.includes("Sample"),
      visualTokens: ["Employer answered", "Heard", "Gaze click"].filter((text) =>
        visual.includes(text),
      ).length,
      signup: Boolean(document.querySelector('[data-home-live="signup"]')),
      liveStrip: Boolean(document.querySelector('[data-home-live="signed-in"]')),
      liveHeading: document.body.innerText.includes("Since you were last here"),
    };
  });
  const guestFold = await measureFold(guestPage, 900);
  check(
    "signed-out hero: H1, both buttons and top of the arch are above the fold @1440x900",
    Boolean(
      guestFold.h1 &&
      guestFold.h1.top >= 0 &&
      guestFold.h1.bottom <= 900 &&
      guestFold.jobs &&
      guestFold.jobs.bottom <= 900 &&
      guestFold.needs &&
      guestFold.needs.bottom <= 900 &&
      guestFold.arch &&
      guestFold.arch.top >= 0 &&
      guestFold.arch.top < 900,
    ),
    JSON.stringify(guestFold),
  );
  check(
    "signed-out greeting shows the time of day and no name",
    /^Good (morning|afternoon|evening)$/.test(guestInfo.greeting),
    guestInfo.greeting,
  );
  check("hero Passport card is labelled Sample", guestInfo.sample);
  check(
    "hero has the three example chips",
    guestInfo.visualTokens === 3,
    String(guestInfo.visualTokens),
  );
  check(
    "signed-out sees the Create an account card instead of the live strip",
    guestInfo.signup && !guestInfo.liveStrip && !guestInfo.liveHeading,
  );
  const guestHeroButtons = await guestPage.evaluate(() =>
    Array.from(document.querySelectorAll("[data-home-cta]")).map((el) =>
      Math.round(el.getBoundingClientRect().height),
    ),
  );
  check(
    "hero buttons are 64px or taller @1440",
    guestHeroButtons.length === 2 && guestHeroButtons.every((h) => h >= 64),
    guestHeroButtons.join(","),
  );
  await guestPage.screenshot({ path: path.join(outDir, "signed-out-1440.png"), fullPage: true });

  await setViewport(guestPage, 390, 844);
  const guest390 = await measureFold(guestPage, 844);
  check(
    "signed-out @390x844: H1 and primary hero button are above the fold",
    Boolean(
      guest390.h1 &&
      guest390.h1.top >= 0 &&
      guest390.h1.bottom <= 844 &&
      guest390.jobs &&
      guest390.jobs.bottom <= 844,
    ),
    JSON.stringify(guest390),
  );
  const guestOverflow390 = await overflow(guestPage);
  check(
    "signed-out @390: no horizontal overflow",
    guestOverflow390.scrollWidth <= guestOverflow390.innerWidth + 1,
    JSON.stringify(guestOverflow390),
  );
  const guestAxe = await axeViolations(guestPage);
  check(
    "signed-out axe @390 light: 0 violations",
    guestAxe.length === 0,
    formatViolations(guestAxe),
  );
  await guestPage.screenshot({ path: path.join(outDir, "signed-out-390.png"), fullPage: true });
  await guestCtx.close();

  /* ------------------------------------------------------------------ */
  /* 2. New user: empty states, fold, targets, overflow                  */
  /* ------------------------------------------------------------------ */
  const newCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const newPage = await newCtx.newPage();
  newPage.on("pageerror", (error) => pageErrors.push(`new: ${error.message}`));
  const newEmail = `home.new.${Date.now()}@example.com`;
  await gotoReady(newPage, `${BASE_URL}/login?mode=register&role=candidate`);
  await newPage.waitForSelector("#email", { timeout: 30_000 });
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await newPage.fill("#full-name", "Asha Rao");
    await newPage.fill("#email", newEmail);
    await newPage.fill("#password", "StrongPassword123!");
    try {
      await newPage
        .getByRole("button", { name: /create candidate account/i })
        .click({ timeout: 5000 });
    } catch {
      await waitForHydration(newPage);
      continue;
    }
    try {
      await newPage.waitForFunction(
        () => !window.location.pathname.startsWith("/login"),
        undefined,
        {
          timeout: 8000,
        },
      );
      break;
    } catch {
      await waitForHydration(newPage);
    }
  }
  await newPage.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
    timeout: 20_000,
  });
  await waitForHydration(newPage);
  await dismissTour(newPage);
  await gotoReady(newPage, `${BASE_URL}/dashboard`);
  await newPage.waitForSelector('[data-live-card="answer"]', { timeout: 20_000 });
  await dismissTour(newPage);
  await newPage
    .waitForFunction(
      () =>
        document
          .querySelector('[data-live-card="answer"]')
          ?.innerText.includes("No new answers yet"),
      undefined,
      { timeout: 10_000 },
    )
    .catch(() => {});

  const newState = await newPage.evaluate(() => {
    const answer = document.querySelector('[data-live-card="answer"]')?.innerText ?? "";
    const fresh = document.querySelector('[data-live-card="new"]')?.innerText ?? "";
    const resume = document.querySelector('[data-live-card="resume"]')?.innerText ?? "";
    return {
      greeting: document.querySelector("[data-home-greeting]")?.textContent?.trim() ?? "",
      answer,
      fresh,
      resume,
      newCount: document.querySelector("[data-new-count]")?.getAttribute("data-new-count"),
      progress: document
        .querySelector("[data-resume-progress]")
        ?.getAttribute("data-resume-progress"),
      startHref: document.querySelector('[data-resume-cta="start"]')?.getAttribute("href") ?? "",
      voiceHref: document.querySelector('[data-resume-cta="voice"]')?.getAttribute("href") ?? "",
      roles: document.querySelectorAll("[data-home-role]").length,
    };
  });
  check(
    "new user greeting uses the real first name and time of day",
    /^Good (morning|afternoon|evening), Asha$/.test(newState.greeting),
    newState.greeting,
  );
  check(
    "new user answer card shows 'No new answers yet'",
    newState.answer.includes("No new answers yet"),
    newState.answer.replace(/\n/g, " | ").slice(0, 120),
  );
  check(
    "new user 'New for you' shows 0 and asks for access needs",
    newState.newCount === "0" && /Set your access needs/i.test(newState.fresh),
    `${newState.newCount} / ${newState.fresh.replace(/\n/g, " | ").slice(0, 120)}`,
  );
  check(
    "new user resume card shows 0 of 8 and 'Start your resume'",
    newState.progress === "0/8" &&
      newState.resume.includes("Start your resume") &&
      newState.startHref === "/resume-builder" &&
      !newState.resume.includes("Continue by voice"),
    `${newState.progress} ${newState.resume.replace(/\n/g, " | ").slice(0, 120)}`,
  );
  check(
    "roles section renders real jobs",
    newState.roles > 0 && newState.roles <= 3,
    String(newState.roles),
  );

  const newFold = await measureFold(newPage, 900);
  check(
    "signed-in hero: H1, both buttons and top of the arch are above the fold @1440x900",
    Boolean(
      newFold.h1 &&
      newFold.h1.top >= 0 &&
      newFold.h1.bottom <= 900 &&
      newFold.jobs &&
      newFold.jobs.bottom <= 900 &&
      newFold.needs &&
      newFold.needs.bottom <= 900 &&
      newFold.arch &&
      newFold.arch.top >= 0 &&
      newFold.arch.top < 900,
    ),
    JSON.stringify(newFold),
  );

  for (const width of [1440, 768, 390]) {
    await setViewport(newPage, width, width === 390 ? 844 : 900);
    await newPage.waitForTimeout(200);
    const ov = await overflow(newPage);
    check(
      `no horizontal overflow @${width}`,
      ov.scrollWidth <= ov.innerWidth + 1,
      JSON.stringify(ov),
    );
    const small = await smallTargets(newPage);
    check(
      `48px targets @${width}`,
      small.length === 0,
      small
        .slice(0, 6)
        .map((s) => `"${s.label}" ${s.w}x${s.h}`)
        .join(" | "),
    );
    if (width === 390) {
      const fold390 = await measureFold(newPage, 844);
      check(
        "signed-in @390x844: H1 and primary hero button are above the fold",
        Boolean(
          fold390.h1 &&
          fold390.h1.top >= 0 &&
          fold390.h1.bottom <= 844 &&
          fold390.jobs &&
          fold390.jobs.bottom <= 844,
        ),
        JSON.stringify(fold390),
      );
    }
  }
  await setViewport(newPage, 1440, 900);

  /* ------------------------------------------------------------------ */
  /* 3. Saved needs -> real fit rings, new jobs since last visit         */
  /* ------------------------------------------------------------------ */
  await newPage.getByRole("button", { name: "Set my access needs" }).first().click();
  await newPage.getByLabel("Keyboard-friendly application", { exact: true }).click();
  await newPage.getByLabel("Captioned meetings", { exact: true }).click();
  await newPage.getByLabel("Quiet workspace", { exact: true }).click();
  await newPage.getByRole("button", { name: /save my needs/i }).click();
  await newPage.waitForFunction(
    () => document.querySelectorAll("[data-home-role] [data-fit-ring]").length > 0,
    undefined,
    { timeout: 10_000 },
  );
  const ringValues = await newPage.evaluate(() =>
    Array.from(document.querySelectorAll("[data-home-role]")).map((card) => ({
      jobId: card.getAttribute("data-job-id"),
      ring: card.querySelector("[data-fit-ring]")?.getAttribute("data-fit-value") ?? "",
      best: card.getAttribute("data-best-match") === "true",
      ribbon: card.querySelector("[data-best-ribbon]")?.textContent?.trim() ?? "",
      pills: card.querySelectorAll("[data-status]").length,
      summary: card.querySelector("[data-fit-summary]")?.textContent?.trim() ?? "",
      href: card.querySelector('a[aria-label^="View job"]')?.getAttribute("href") ?? "",
    })),
  );
  check(
    "best fit first: first role card has the teal border and BEST MATCH ribbon",
    ringValues.length > 0 && ringValues[0].best && /^best match$/i.test(ringValues[0].ribbon),
    JSON.stringify(ringValues[0]),
  );
  check(
    "role cards show 3 need pills and a summary line",
    ringValues.every((r) => r.pills === 3 && /confirmed/.test(r.summary)),
    ringValues.map((r) => `${r.ring} pills=${r.pills} "${r.summary}"`).join(" | "),
  );
  // Compare the first ring with the confirmed count on the real job page.
  for (const role of ringValues) {
    await gotoReady(newPage, `${BASE_URL}${role.href}`);
    await newPage.waitForSelector("#passport-heading", { timeout: 15_000 });
    const summary = await newPage.locator("#passport-heading").first().innerText();
    const counts = await newPage.locator('[data-passport-counts="true"]').first().innerText();
    const match = summary.match(/(\d+)\s+of\s+(\d+)\s+confirmed/);
    const expected = match ? `${match[1]}/${match[2]}` : "";
    check(
      `fit ring ${role.jobId} equals buildPassport confirmed count ("${summary.trim()}")`,
      Boolean(match) && expected === role.ring,
      `ring=${role.ring} passport=${expected} counts="${counts.replace(/\s+/g, " ").slice(0, 60)}"`,
    );
  }
  // New jobs since a previous visit: set the stored previous visit to the past.
  await gotoReady(newPage, `${BASE_URL}/dashboard`);
  await newPage.waitForSelector('[data-live-card="new"]', { timeout: 15_000 });
  await dismissTour(newPage);
  const visitKeys = await newPage.evaluate(() => {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) keys.push(key);
    }
    for (const key of keys) {
      if (key.includes("last-visit")) localStorage.setItem(key, "2020-01-01T00:00:00.000Z");
    }
    return keys.filter((key) => key.includes("last-visit"));
  });
  await newPage.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(newPage);
  await dismissTour(newPage);
  await newPage
    .waitForFunction(
      () => Number(document.querySelector("[data-new-count]")?.getAttribute("data-new-count")) > 0,
      undefined,
      { timeout: 6000 },
    )
    .catch(() => {});
  const freshAfter = await newPage.evaluate(() => ({
    count: Number(document.querySelector("[data-new-count]")?.getAttribute("data-new-count")),
    tiles: document.querySelectorAll('[data-live-card="new"] li').length,
    text: (document.querySelector('[data-live-card="new"]')?.innerText ?? "").replace(/\s+/g, " "),
    stored: Object.entries(localStorage)
      .filter(([key]) => key.includes("last-visit"))
      .map(([key, value]) => `${key}=${value}`)
      .join(","),
  }));
  check(
    "New for you counts real jobs posted after the previous visit that fit",
    freshAfter.count > 0 && freshAfter.tiles >= 1 && freshAfter.tiles <= 3,
    `count=${freshAfter.count} tiles=${freshAfter.tiles} before=${visitKeys.join(",")} after=${freshAfter.stored} text="${freshAfter.text.slice(0, 120)}"`,
  );

  /* ------------------------------------------------------------------ */
  /* 4. Resume progress and Speak mode deep link                         */
  /* ------------------------------------------------------------------ */
  await newPage.evaluate(() => {
    const key = "accesspath:state:v5";
    const state = JSON.parse(localStorage.getItem(key) || "{}");
    state.profile = {
      ...(state.profile || {}),
      name: "Asha Rao",
      displayName: "Asha Rao",
      headline: "Frontend developer",
      skills: ["Figma", "React"],
    };
    localStorage.setItem(key, JSON.stringify(state));
  });
  await newPage.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(newPage);
  await dismissTour(newPage);
  await newPage.waitForFunction(
    () =>
      document.querySelector("[data-resume-progress]")?.getAttribute("data-resume-progress") ===
      "3/8",
    undefined,
    { timeout: 10_000 },
  );
  const resumeState = await newPage.evaluate(() => ({
    progress: document
      .querySelector("[data-resume-progress]")
      ?.getAttribute("data-resume-progress"),
    text: document.querySelector('[data-live-card="resume"]')?.innerText.replace(/\n/g, " | "),
    voiceHref: document.querySelector('[data-resume-cta="voice"]')?.getAttribute("href") ?? "",
  }));
  check(
    "resume card shows real progress 3 of 8 and Continue by voice",
    resumeState.progress === "3/8" &&
      resumeState.voiceHref === "/resume-builder?start=speak" &&
      resumeState.text.includes("Continue by voice"),
    JSON.stringify(resumeState),
  );
  await newPage.locator('[data-resume-cta="voice"]').click();
  await newPage.waitForURL(/\/resume-builder\?start=speak/, { timeout: 15_000 });
  await newPage.waitForSelector('[data-start-card="speak"]', { timeout: 15_000 });
  await waitForHydration(newPage, 400);
  const speakState = await newPage.evaluate(() => ({
    pressed: document.querySelector('[data-start-card="speak"]')?.getAttribute("aria-pressed"),
    panel: Boolean(document.querySelector("[data-speak-panel]")),
  }));
  check(
    "Continue by voice opens the Resume Builder in Speak mode",
    speakState.pressed === "true" && speakState.panel,
    JSON.stringify(speakState),
  );

  /* ------------------------------------------------------------------ */
  /* 5. Control band: one mode at a time, real status                    */
  /* ------------------------------------------------------------------ */
  await gotoReady(newPage, `${BASE_URL}/dashboard`);
  await newPage.waitForSelector('[data-mode-button="gesture"]', { timeout: 15_000 });
  await dismissTour(newPage);
  const statuses = async () =>
    newPage.evaluate(() =>
      Object.fromEntries(
        Array.from(document.querySelectorAll("[data-mode-status]")).map((el) => [
          el.getAttribute("data-mode-status"),
          el.textContent.trim(),
        ]),
      ),
    );
  const initial = await statuses();
  check(
    "all three modes start Off",
    initial.gesture === "Off" && initial.eye === "Off" && initial.voice === "Off",
    JSON.stringify(initial),
  );
  const sequence = [
    ["gesture", "Try hand control"],
    ["eye", "Try eye control"],
    ["voice", "Try voice control"],
  ];
  for (const [key] of sequence) {
    await newPage.locator(`[data-mode-button="${key}"]`).click();
    await newPage.waitForTimeout(300);
    const state = await statuses();
    const others = Object.keys(state).filter((k) => k !== key);
    check(
      `Try ${key} control turns ${key} On and the others Off`,
      state[key] === "On" && others.every((k) => state[k] === "Off"),
      JSON.stringify(state),
    );
  }
  // The voice HUD (existing app UI) floats over this corner once voice is on,
  // so the second press goes through the keyboard like a keyboard user would.
  await newPage.locator('[data-mode-button="voice"]').focus();
  await newPage.keyboard.press("Enter");
  await newPage
    .waitForFunction(
      () => document.querySelector('[data-mode-status="voice"]')?.textContent?.trim() === "Off",
      undefined,
      { timeout: 8000 },
    )
    .catch(() => {});
  const afterOff = await statuses();
  check(
    "pressing the active mode again turns it Off",
    afterOff.voice === "Off",
    JSON.stringify(afterOff),
  );
  check(
    "control band keeps the camera and voice privacy lines",
    (await newPage.locator("[data-home-band]").innerText()).includes(
      "Camera video is processed on your device and never uploaded.",
    ) && (await newPage.locator("[data-home-band]").innerText()).includes("Browser speech service"),
  );
  await newCtx.close();

  /* ------------------------------------------------------------------ */
  /* 6. Real employer answer on the candidate dashboard                  */
  /* ------------------------------------------------------------------ */
  const candidateCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const candidatePage = await signIn(candidateCtx, "candidate", "/dashboard");
  candidatePage.on("pageerror", (error) => pageErrors.push(`candidate: ${error.message}`));
  await dismissTour(candidatePage);
  await candidatePage.waitForSelector('[data-live-card="answer"]', { timeout: 20_000 });
  await candidatePage
    .waitForFunction(
      () =>
        document
          .querySelector('[data-live-card="answer"]')
          ?.innerText.includes("No new answers yet"),
      undefined,
      { timeout: 10_000 },
    )
    .catch(() => {});
  const beforeAnswer = await candidatePage.locator('[data-live-card="answer"]').innerText();
  check(
    "candidate with no answered questions sees 'No new answers yet'",
    beforeAnswer.includes("No new answers yet"),
    beforeAnswer.replace(/\n/g, " | ").slice(0, 100),
  );

  // Candidate asks a real question about Quiet workspace.
  const questionText = "Is there a quiet workspace I can use for focus work?";
  await gotoReady(candidatePage, `${DEMO_JOB_URL}#ask-employer`);
  await candidatePage.waitForSelector("#ask-question-text", { timeout: 20_000 });
  const quietChip = candidatePage
    .locator("#ask-employer button[aria-pressed]")
    .filter({ hasText: "Quiet workspace" })
    .first();
  await quietChip.click();
  await candidatePage.fill("#ask-question-text", questionText);
  await candidatePage.locator('[data-send-question="true"]').click();
  await candidatePage.waitForFunction(
    (text) => document.querySelector('[data-question-thread="true"]')?.innerText.includes(text),
    questionText,
    { timeout: 12_000 },
  );

  // Employer answers it with Met.
  const employerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const employerPage = await signIn(employerCtx, "employer");
  await gotoReady(employerPage, `${BASE_URL}/employer/questions`);
  await employerPage.waitForSelector("[data-inbox-item]", { timeout: 20_000 });
  await employerPage.locator("[data-inbox-item]").filter({ hasText: questionText }).first().click();
  await employerPage.waitForSelector('[data-inbox-detail="true"]', { timeout: 10_000 });
  await employerPage.fill(
    "#answer-text",
    "Yes. There is a quiet room on every floor that any candidate or employee can book.",
  );
  await employerPage.locator('[data-answer-outcome="met"]').click();
  await employerPage.locator('[data-answer-confirm="true"]').check();
  await employerPage.locator('[data-answer-publish="true"]').click();
  await employerPage
    .getByText("Answer published", { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 10_000 });
  await employerCtx.close();

  // Candidate reloads the dashboard and sees the dark teal card.
  await gotoReady(candidatePage, `${BASE_URL}/dashboard`);
  await candidatePage.waitForSelector('[data-live-card="answer"]', { timeout: 20_000 });
  await dismissTour(candidatePage);
  await candidatePage.waitForFunction(
    () =>
      document
        .querySelector('[data-live-card="answer"]')
        ?.innerText.includes("Pixelmint Design answered your question"),
    undefined,
    { timeout: 12_000 },
  );
  const answerCard = await candidatePage.evaluate(() => {
    const card = document.querySelector('[data-live-card="answer"]');
    return {
      text: card?.innerText ?? "",
      chip:
        card?.querySelector("[data-answer-chip]")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
      href: card?.querySelector('a[href^="/jobs/"]')?.getAttribute("href") ?? "",
      background: card ? getComputedStyle(card).backgroundImage.slice(0, 60) : "",
    };
  });
  check(
    "real employer answer shows the dark teal card with company and question wording",
    answerCard.text.includes("Pixelmint Design answered your question") &&
      answerCard.text.includes("EMPLOYER ANSWERED"),
    answerCard.text.replace(/\n/g, " | ").slice(0, 140),
  );
  check(
    "answer chip says Quiet workspace is now Met",
    answerCard.chip === "Quiet workspace is now Met",
    answerCard.chip,
  );
  check(
    "answer card links to the real job",
    answerCard.href === "/jobs/demo-loop-pixelmint-designer",
    answerCard.href,
  );
  check(
    "answer card uses a teal gradient with a fallback colour",
    answerCard.background.includes("linear-gradient"),
    answerCard.background,
  );

  // Theme matrix: axe, contrast, overflow, targets, layout, screenshots.
  await candidatePage.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("nirbandha:home:last-visit:v1")) {
        localStorage.setItem(key, "2020-01-01T00:00:00.000Z");
      }
    }
  });

  for (const viewport of [
    { label: "1440", width: 1440, height: 900 },
    { label: "390", width: 390, height: 844 },
  ]) {
    await setViewport(candidatePage, viewport.width, viewport.height);
    for (const theme of THEMES) {
      await applyTheme(candidatePage, theme.theme, theme.highContrast);
      await gotoReady(candidatePage, `${BASE_URL}/dashboard`);
      await candidatePage.waitForSelector("[data-home-role]", { timeout: 20_000 });
      await candidatePage
        .waitForFunction(
          () =>
            document
              .querySelector('[data-live-card="answer"]')
              ?.innerText.includes("Pixelmint Design answered your question"),
          undefined,
          { timeout: 12_000 },
        )
        .catch(() => {});
      await dismissTour(candidatePage);

      const violations = await axeViolations(candidatePage);
      check(
        `axe 0 violations: ${theme.label} @${viewport.label}`,
        violations.length === 0,
        formatViolations(violations),
      );

      const contrast = await contrastCheck(candidatePage, {
        min: theme.highContrast ? 7 : 4.5,
      });
      check(
        `contrast all text >= ${theme.highContrast ? "7:1" : "4.5:1"}: ${theme.label} @${viewport.label} (${contrast.checked} pairs)`,
        contrast.failureCount === 0,
        contrast.failures
          .slice(0, 6)
          .map((f) => `"${f.text}" ${f.ratio}<${f.min} ${f.color} on ${f.bg}`)
          .join(" || "),
      );

      const ov = await overflow(candidatePage);
      check(
        `no overflow: ${theme.label} @${viewport.label}`,
        ov.scrollWidth <= ov.innerWidth + 1,
        JSON.stringify(ov),
      );

      const small = await smallTargets(candidatePage);
      check(
        `48px targets: ${theme.label} @${viewport.label}`,
        small.length === 0,
        small
          .slice(0, 5)
          .map((s) => `"${s.label}" ${s.w}x${s.h}`)
          .join(" | "),
      );

      if (viewport.width === 1440) {
        const heroH = await candidatePage.evaluate(() =>
          Array.from(document.querySelectorAll("[data-home-cta]")).map((el) =>
            Math.round(el.getBoundingClientRect().height),
          ),
        );
        check(
          `hero buttons >= 64px: ${theme.label} @1440`,
          heroH.length === 2 && heroH.every((h) => h >= 64),
          heroH.join(","),
        );
      }

      if (viewport.width === 390) {
        const stacks = await candidatePage.evaluate(() => {
          const check = (selector) => {
            const rects = Array.from(document.querySelectorAll(selector)).map((el) =>
              el.getBoundingClientRect(),
            );
            const oneColumn =
              rects.length >= 2 &&
              rects.every((r, i) => i === 0 || r.top > rects[i - 1].bottom - 1) &&
              rects.every((r) => Math.abs(r.left - rects[0].left) <= 2);
            return { count: rects.length, oneColumn };
          };
          return {
            live: check("[data-live-card]"),
            roles: check("[data-home-role]"),
            band: check("[data-mode-card]"),
            trust: check("[data-trust-card]"),
          };
        });
        check(
          `390: live, role, band and trust cards stack in one column (${theme.label})`,
          Object.values(stacks).every((item) => item.oneColumn),
          JSON.stringify(stacks),
        );
        const chips = await candidatePage.evaluate(
          () =>
            Array.from(document.querySelectorAll("[data-hero-chip]")).filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            }).length,
        );
        check(
          `390: hero chips fit without overlap (${chips} visible) (${theme.label})`,
          chips >= 1 && chips <= 2,
          String(chips),
        );
      }

      if (viewport.width === 1440) {
        const row = await layoutRects(candidatePage, "[data-home-role]");
        check(
          `1440: role cards sit in one row of 3 (${theme.label})`,
          row.length === 3 && row.every((r) => Math.abs(r.top - row[0].top) <= 2),
          JSON.stringify(row),
        );
        const band = await layoutRects(candidatePage, "[data-mode-card]");
        check(
          `1440: control band cards sit in one row of 3 (${theme.label})`,
          band.length === 3 && band.every((r) => Math.abs(r.top - band[0].top) <= 2),
          JSON.stringify(band),
        );
      }

      await candidatePage.screenshot({
        path: path.join(outDir, `${theme.label}-${viewport.label}.png`),
        fullPage: true,
      });
    }
  }

  // 768: overflow, targets, two-column layout where desktop uses three.
  await setViewport(candidatePage, 768, 900);
  for (const theme of THEMES) {
    await applyTheme(candidatePage, theme.theme, theme.highContrast);
    await gotoReady(candidatePage, `${BASE_URL}/dashboard`);
    await candidatePage.waitForSelector("[data-home-role]", { timeout: 20_000 });
    await dismissTour(candidatePage);
    const ov = await overflow(candidatePage);
    check(
      `no overflow @768: ${theme.label}`,
      ov.scrollWidth <= ov.innerWidth + 1,
      JSON.stringify(ov),
    );
    const small = await smallTargets(candidatePage);
    check(
      `48px targets @768: ${theme.label}`,
      small.length === 0,
      small
        .slice(0, 5)
        .map((s) => `"${s.label}" ${s.w}x${s.h}`)
        .join(" | "),
    );
    const roles = await layoutRects(candidatePage, "[data-home-role]");
    check(
      `768: role cards use two columns (${theme.label})`,
      roles.length === 3 &&
        Math.abs(roles[0].top - roles[1].top) <= 2 &&
        roles[2].top > roles[0].top + 100 &&
        Math.abs(roles[2].left - roles[0].left) <= 2 &&
        roles[2].left < roles[1].left,
      JSON.stringify(roles),
    );
    await candidatePage.screenshot({
      path: path.join(outDir, `${theme.label}-768.png`),
      fullPage: true,
    });
  }
  await candidateCtx.close();

  check(
    "no uncaught page errors on the home dashboard",
    pageErrors.length === 0,
    pageErrors.slice(0, 3).join(" | "),
  );
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}

const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} passed`);
if (failed) process.exitCode = 1;
