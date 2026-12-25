import { chromium } from "playwright-core";

const chrome =
  process.env["AUDIT_CHROME"] || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const url = "http://127.0.0.1:8080/jobs/demo-job-kaveri-analyst";
const NEEDS = [
  "screen_reader",
  "captioned_meetings",
  "step_free_access",
  "accessible_washrooms",
  "assistive_tech",
];

const browser = await chromium.launch({ executablePath: chrome, headless: true });
const context = await browser.newContext({ viewport: { width: 390, height: 1400 } });
await context.addInitScript(
  (s) => {
    window.localStorage.setItem("accesspath:state:v5", JSON.stringify(s));
  },
  {
    theme: "light",
    highContrast: false,
    motion: "reduced",
    profile: { accessibilityPreferences: NEEDS },
  },
);
const page = await context.newPage();
await page.goto(url, { waitUntil: "networkidle" });
await page.waitForSelector("#passport-heading");
await page.waitForTimeout(1500);
console.log("LS", await page.evaluate(() => localStorage.getItem("accesspath:state:v5")));
console.log(
  "CARD",
  (await page.locator('[data-hands-free-read-target="passport"]').innerText()).slice(0, 400),
);
const noThanks = page.getByRole("button", { name: /no thanks/i });
if (await noThanks.isVisible().catch(() => false)) await noThanks.click();
await page.waitForTimeout(800);

const card = page.locator('[data-hands-free-read-target="passport"]');
const summary = await page.locator("[data-passport-summary]").first().innerText();
const rows = card.locator("li > button[aria-expanded]");
const rowCount = await rows.count();
const out = { summary, rowCount, rows: [], overflow: {} };
for (let i = 0; i < rowCount; i++) {
  const row = rows.nth(i);
  const box = await row.boundingBox();
  const name = (await row.ariaSnapshot()).split("\n")[0];
  const height = box ? Math.round(box.height) : 0;
  out.rows.push({ name, height, meets44: height >= 44 });
}
out.overflow.phone = await page.evaluate(
  () => document.documentElement.scrollWidth - window.innerWidth,
);
// Keyboard order: tab from the row's previous element reaches rows in DOM order.
await rows.first().focus();
await page.keyboard.press("Tab");
out.focusAfterFirstRow = await page.evaluate(() => {
  const el = document.activeElement;
  return {
    tag: el?.tagName,
    id: el?.id,
    text: (el?.textContent ?? "").trim().slice(0, 60),
    ring: el ? getComputedStyle(el).outlineStyle + " / " + getComputedStyle(el).boxShadow : "",
  };
});
// Open the first row and capture the panel text.
await rows.first().click();
const panelText = await card.locator("li").first().innerText();
out.panelText = panelText.replace(/\s+/g, " ").slice(0, 500);
// First action button label.
out.primaryAction = await page
  .locator("[data-passport-primary]")
  .first()
  .innerText()
  .catch(() => "none");
console.log(JSON.stringify(out, null, 2));
await browser.close();
