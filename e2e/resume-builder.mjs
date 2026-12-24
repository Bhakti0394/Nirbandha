// Resume Builder checks: Speak mode with mocked speech, fair check, job fit,
// axe on light/dark/contrast at 1440/390, overflow and 48px targets.
import {
  BASE_URL,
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

function formatViolations(violations) {
  return violations
    .map(
      (v) =>
        `${v.id}(${v.impact}): ${v.nodes.map((n) => `${n.target.join(" ")} ${n.summary}`).join(" ; ")}`,
    )
    .join(" || ")
    .slice(0, 700);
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

async function smallTargets(page, selector) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector);
    if (!root) return [{ label: selector, w: 0, h: 0 }];
    const nodes = Array.from(root.querySelectorAll("button, a[href]")).filter((el) => {
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden";
    });
    return nodes
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          label: (el.getAttribute("aria-label") || el.textContent || el.tagName)
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 40),
          w: Math.round(rect.width),
          h: Math.round(rect.height),
        };
      })
      .filter((item) => item.w < 48 || item.h < 48);
  }, selector);
}

const dbPath = freshDbPath("resume");
await seedDemoDb(dbPath);
const server = await startServer(dbPath);
// Warm the dev server routes so the first page load is not a cold compile.
for (const route of ["/login?role=candidate", "/resume-builder"]) {
  await fetch(`${BASE_URL}${route}`).catch(() => {});
}
const browser = await launchBrowser();
let failed = false;

const SPEECH_MOCK = () => {
  window.__spoken = [];
  window.__micStarts = 0;
  window.__activeRec = null;
  class MockRecognition {
    constructor() {
      this.lang = "";
      this.continuous = false;
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onresult = null;
      this.onend = null;
      this.onerror = null;
    }
    start() {
      window.__micStarts += 1;
      window.__activeRec = this;
    }
    stop() {
      if (window.__activeRec === this) window.__activeRec = null;
    }
    abort() {
      if (window.__activeRec === this) window.__activeRec = null;
    }
  }
  window.SpeechRecognition = MockRecognition;
  window.webkitSpeechRecognition = MockRecognition;
  window.__say = (text) => {
    const rec = window.__activeRec;
    if (!rec || typeof rec.onresult !== "function") return false;
    rec.onresult({
      resultIndex: 0,
      results: [{ isFinal: true, length: 1, 0: { transcript: text } }],
    });
    return true;
  };
  class MockUtterance {
    constructor(text) {
      this.text = text;
      this.onend = null;
    }
  }
  window.SpeechSynthesisUtterance = MockUtterance;
  const synth = {
    speak(u) {
      window.__spoken.push(u.text);
      setTimeout(() => {
        if (typeof u.onend === "function") u.onend();
      }, 20);
    },
    cancel() {},
    getVoices() {
      return [];
    },
    pause() {},
    resume() {},
  };
  try {
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  } catch {
    window.speechSynthesis = synth;
  }
};

async function waitStatus(page, predicate) {
  await page.waitForFunction(
    (source) => {
      const el = document.querySelector("[data-speak-status]");
      const text = (el?.textContent || "").trim();
      return new Function("text", `return (${source})(text)`)(text);
    },
    predicate.toString(),
    { timeout: 15_000 },
  );
}

/** Waits until the mocked microphone is open again after a read-back. */
async function waitMic(page) {
  await page.waitForFunction(() => window.__activeRec !== null, undefined, { timeout: 15_000 });
}

async function waitPromptChange(page, previous) {
  await page.waitForFunction(
    (prompt) => {
      const el = document.querySelector("[data-speak-prompt]");
      return el && el.textContent.trim() !== prompt;
    },
    previous,
    { timeout: 15_000 },
  );
  return (await page.locator("[data-speak-prompt]").innerText()).trim();
}

try {
  // ---------------- Speak mode with mocked speech -------------------------
  const speakContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await speakContext.addInitScript(SPEECH_MOCK);
  const speakPage = await signIn(speakContext, "candidate");
  await gotoReady(speakPage, `${BASE_URL}/resume-builder`);
  await speakPage.waitForSelector('[data-start-card="speak"]', { timeout: 20_000 });

  check(
    "privacy line next to Speak option",
    (await speakPage.getByText(/Speaking uses your browser's speech service/).count()) > 0,
  );
  check(
    "time line under start cards",
    (await speakPage.getByText("Take your time. Nothing is timed.").count()) > 0,
  );
  const cardHeights = await speakPage.evaluate(() =>
    Array.from(document.querySelectorAll("[data-start-card]")).map((el) =>
      Math.round(el.getBoundingClientRect().height),
    ),
  );
  check(
    "start cards are at least 96px tall",
    cardHeights.length === 3 && cardHeights.every((h) => h >= 96),
    `heights=${cardHeights.join(",")}`,
  );
  check(
    "microphone does not start before the user picks Speak",
    (await speakPage.evaluate(() => window.__micStarts)) === 0,
  );

  await speakPage.click('[data-start-card="speak"]');
  await speakPage.waitForSelector('[data-speak-panel="true"]', { timeout: 10_000 });
  await waitStatus(speakPage, "(t) => t === 'Listening'");

  const firstPrompt = (await speakPage.locator("[data-speak-prompt]").innerText()).trim();
  const spokenFirst = await speakPage.evaluate(() => window.__spoken.at(-1));
  check(
    "Janvi reads the first question aloud",
    spokenFirst === firstPrompt,
    `spoken="${spokenFirst}"`,
  );
  check(
    "microphone starts after Speak is picked",
    (await speakPage.evaluate(() => window.__micStarts)) >= 1,
  );

  const speakPanelTargets = await smallTargets(speakPage, '[data-speak-panel="true"]');
  check(
    "listening panel targets are at least 48px",
    speakPanelTargets.length === 0,
    JSON.stringify(speakPanelTargets),
  );

  const axeSpeak = await axeViolations(speakPage);
  check(
    "axe 0 violations: Resume Builder Speak panel — light @1440",
    axeSpeak.length === 0,
    axeSpeak.length ? formatViolations(axeSpeak) : "0 violations",
  );

  // Answer 1: keep with "yes".
  await speakPage.evaluate(() => window.__say("Komal Testing"));
  await waitStatus(speakPage, "(t) => t.startsWith('I heard: Komal Testing')");
  const readBack = await speakPage.evaluate(() => window.__spoken.at(-1));
  check(
    "Janvi reads the answer back with the three choices",
    /Say yes to keep, again to redo, or skip/.test(readBack || ""),
    readBack,
  );
  await waitMic(speakPage);
  await speakPage.evaluate(() => window.__say("yes"));
  let currentPrompt = await waitPromptChange(speakPage, firstPrompt);
  await waitStatus(speakPage, "(t) => t === 'Listening'");
  const previewAfterOne = await speakPage
    .locator('[role="region"][aria-label="Live resume preview"]')
    .innerText();
  check("kept answer appears in the resume preview", previewAfterOne.includes("Komal Testing"));

  // Answer 2: skip.
  await speakPage.evaluate(() => window.__say("Second Answer Skipped"));
  await waitStatus(speakPage, "(t) => t.startsWith('I heard: Second Answer Skipped')");
  await waitMic(speakPage);
  await speakPage.evaluate(() => window.__say("skip"));
  currentPrompt = await waitPromptChange(speakPage, currentPrompt);
  await waitStatus(speakPage, "(t) => t === 'Listening'");
  const previewAfterSkip = await speakPage
    .locator('[role="region"][aria-label="Live resume preview"]')
    .innerText();
  check("skipped answer is not saved", !previewAfterSkip.includes("Second Answer Skipped"));

  // Answer 3: keep.
  await speakPage.evaluate(() => window.__say("Third Answer Kept"));
  await waitStatus(speakPage, "(t) => t.startsWith('I heard: Third Answer Kept')");
  await waitMic(speakPage);
  await speakPage.evaluate(() => window.__say("yes"));
  await waitPromptChange(speakPage, currentPrompt);
  await waitStatus(speakPage, "(t) => t === 'Listening'");
  const previewAfterThree = await speakPage
    .locator('[role="region"][aria-label="Live resume preview"]')
    .innerText();
  check(
    "third kept answer appears in the resume preview",
    previewAfterThree.includes("Third Answer Kept"),
  );

  // Stop listening.
  await speakPage.getByRole("button", { name: /Stop listening/i }).click();
  await waitStatus(speakPage, "(t) => t === 'Listening stopped.'");
  check(
    "Stop listening stops the microphone and offers Start listening",
    (await speakPage.evaluate(() => window.__activeRec === null)) &&
      (await speakPage.getByRole("button", { name: /Start listening/i }).count()) === 1,
  );

  // Switch to Type without losing answers.
  await speakPage.click('[data-start-card="type"]');
  await speakPage.waitForSelector("input[aria-label], textarea[aria-label]", { timeout: 10_000 });
  const previewAfterSwitch = await speakPage
    .locator('[role="region"][aria-label="Live resume preview"]')
    .innerText();
  check(
    "switching Speak to Type keeps the answers",
    previewAfterSwitch.includes("Komal Testing") &&
      previewAfterSwitch.includes("Third Answer Kept"),
  );
  await speakContext.close();

  // ---------------- Fair check and job fit (type mode) --------------------
  const typeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await signIn(typeContext, "candidate");
  await gotoReady(page, `${BASE_URL}/resume-builder`);
  await page.waitForSelector('[data-start-card="type"]', { timeout: 20_000 });

  check(
    "disability line is always shown",
    (await page
      .getByText(/You never need to share a disability to use Nirbandha or to apply/)
      .count()) > 0,
  );
  check(
    "fair check clean state before typing",
    (await page.locator('[data-fair-clean="true"]').count()) === 1,
  );

  const questionField = page
    .locator(
      'section[aria-label="Resume questions"] input, section[aria-label="Resume questions"] textarea',
    )
    .first();
  await questionField.waitFor({ state: "visible", timeout: 15_000 });
  await questionField.fill("DOB: 12/04/1998, Married");
  await page.waitForSelector('[data-fair-finding="birth"]', { timeout: 8_000 });
  await page.waitForSelector('[data-fair-finding="marital"]', { timeout: 8_000 });
  check(
    "two findings appear for DOB and Married",
    (await page.locator("[data-fair-finding]").count()) === 2,
  );

  const fairTargets = await smallTargets(page, '[data-fair-check="true"]');
  check(
    "fair check targets are at least 48px",
    fairTargets.length === 0,
    JSON.stringify(fairTargets),
  );

  await page
    .locator('[data-fair-finding="birth"]')
    .getByRole("button", { name: "Keep it" })
    .click();
  check(
    "Keep it hides the finding without removing text",
    (await page.locator('[data-fair-finding="birth"]').count()) === 0 &&
      (await questionField.inputValue()).includes("DOB: 12/04/1998"),
  );

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(page);
  await page.waitForSelector('[data-start-card="type"]', { timeout: 15_000 });
  const fieldAgain = page
    .locator(
      'section[aria-label="Resume questions"] input, section[aria-label="Resume questions"] textarea',
    )
    .first();
  await fieldAgain.fill("DOB: 12/04/1998, Married");
  await page.waitForSelector('[data-fair-finding="birth"]', { timeout: 8_000 });
  await page.waitForSelector('[data-fair-finding="marital"]', { timeout: 8_000 });
  await page.locator('[data-fair-finding="birth"]').getByRole("button", { name: "Remove" }).click();
  await page.waitForFunction(
    () => document.querySelectorAll("[data-fair-finding]").length === 1,
    undefined,
    { timeout: 8_000 },
  );
  await page
    .locator('[data-fair-finding="marital"]')
    .getByRole("button", { name: "Remove" })
    .click();
  await page.waitForSelector('[data-fair-clean="true"]', { timeout: 8_000 });
  check(
    "Remove clears both findings from the resume text",
    (await fieldAgain.inputValue()) === "" &&
      !(
        await page.locator('[role="region"][aria-label="Live resume preview"]').innerText()
      ).includes("Married"),
  );

  // Add a skill via a fit chip.
  for (let i = 0; i < 8; i += 1) {
    if (
      (await page.locator('input[aria-label="Skills"], textarea[aria-label="Skills"]').count()) > 0
    )
      break;
    await page.getByRole("button", { name: "Skip for now" }).click();
    await page.waitForTimeout(150);
  }
  check(
    "fit panel empty state before skills",
    (await page.locator('[data-fit-panel="true"]').innerText()).includes(
      "Add your skills to see which jobs fit.",
    ),
  );
  const skillsField = page
    .locator('input[aria-label="Skills"], textarea[aria-label="Skills"]')
    .first();
  await skillsField.fill("React, TypeScript");
  await page.waitForSelector("[data-fit-job]", { timeout: 10_000 });
  const rowCount = await page.locator("[data-fit-job]").count();
  check("fit panel shows up to 3 jobs", rowCount >= 1 && rowCount <= 3, `rows=${rowCount}`);
  check(
    "fit panel disclaimer is shown",
    (await page.locator('[data-fit-panel="true"]').innerText()).includes(
      "Only add skills you really have.",
    ),
  );

  const firstRow = page.locator("[data-fit-job]").first();
  const fitJobId = await firstRow.getAttribute("data-fit-job");
  const countBefore = (await firstRow.locator("[data-fit-count]").innerText()).trim();
  const match = countBefore.match(/^(\d+) of (\d+) required skills$/);
  const addButton = firstRow.getByRole("button", { name: /^Add / }).first();
  const addLabel = (await addButton.innerText()).trim();
  const addedSkill = addLabel.replace(/^Add\s+/, "");
  const urlBefore = page.url();
  await addButton.click();
  await page.waitForFunction(
    ({ id, expected }) => {
      const row = document.querySelector(`[data-fit-job="${id}"] [data-fit-count]`);
      return row && row.textContent.trim() === expected;
    },
    {
      id: fitJobId,
      expected: `${Number(match?.[1]) + 1} of ${match?.[2]} required skills`,
    },
    { timeout: 8_000 },
  );
  const previewSkills = await page
    .locator('[role="region"][aria-label="Live resume preview"]')
    .innerText();
  check(
    "Add skill raises 'x of y' by 1 without a reload",
    Boolean(match) && page.url() === urlBefore && previewSkills.includes(addedSkill),
    `before="${countBefore}" after="${Number(match?.[1]) + 1} of ${match?.[2]} required skills" skill="${addedSkill}"`,
  );

  const fitTargets = await smallTargets(page, '[data-fit-panel="true"]');
  check("fit panel targets are at least 48px", fitTargets.length === 0, JSON.stringify(fitTargets));
  const startTargets = await smallTargets(
    page,
    'section[aria-label="Choose how to build your resume"]',
  );
  check(
    "start card targets are at least 48px",
    startTargets.length === 0,
    JSON.stringify(startTargets),
  );

  // ---------------- axe, overflow and responsive --------------------------
  for (const vp of VIEWPORTS) {
    await setViewport(page, vp.width, vp.height);
    for (const t of THEMES) {
      await applyTheme(page, t.theme, t.highContrast);
      await gotoReady(page, `${BASE_URL}/resume-builder`);
      await page.waitForSelector('[data-start-card="speak"]', { timeout: 15_000 });
      await page.waitForSelector('[data-fair-clean="true"]', { timeout: 15_000 });
      const violations = await axeViolations(page);
      check(
        `axe 0 violations: Resume Builder — ${t.label} @${vp.label}`,
        violations.length === 0,
        violations.length ? formatViolations(violations) : "0 violations",
      );
      if (vp.width === 390) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        check(
          `no horizontal overflow at 390 — ${t.label} @390`,
          overflow <= 1,
          `overflow=${overflow}px`,
        );
      }
    }
  }

  // Cards stack at 390 (one column).
  await setViewport(page, 390, 844);
  const stacked = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("[data-start-card]")).map((el) =>
      el.getBoundingClientRect(),
    );
    return (
      cards.length === 3 &&
      cards[1].top >= cards[0].bottom - 1 &&
      cards[2].top >= cards[1].bottom - 1
    );
  });
  check("start cards stack at 390", stacked);

  // Three cards in a row at 1440.
  await setViewport(page, 1440, 900);
  const inRow = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll("[data-start-card]")).map((el) =>
      el.getBoundingClientRect(),
    );
    return (
      cards.length === 3 &&
      Math.abs(cards[0].top - cards[1].top) < 2 &&
      cards[0].right <= cards[1].left + 1
    );
  });
  check("start cards sit in one row at 1440", inRow);
  await typeContext.close();
} catch (err) {
  failed = true;
  console.error("RESUME BUILDER CRASH:", err);
} finally {
  await browser.close();
  await stopServer(server);
  await cleanupE2eMongo();
}

const failures = results.filter((r) => !r.ok);
console.log(`\nSUMMARY: ${results.length - failures.length}/${results.length} checks passed`);
if (failed || failures.length) process.exit(1);
