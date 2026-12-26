/**
 * Playwright verification for the rebuilt signed-out gate, sign-in and sign-up pages.
 *
 * Run: node e2e/auth-wow.mjs
 */
import {
  BASE_URL,
  CREDENTIALS,
  axeViolations,
  freshDbPath,
  gotoReady,
  launchBrowser,
  seedDemoDb,
  startServer,
  stopServer,
  waitForHydration,
} from "./common.mjs";

const results = [];
function check(name, pass, detail = "") {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const GUIDE_KEY = "nirbandha:guide-seen-v1";

async function prepare(context) {
  await context.addInitScript((key) => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // ignore
    }
  }, GUIDE_KEY);
}

async function targetSizes(page) {
  return page.evaluate(() => {
    const items = [];
    const nodes = document.querySelectorAll(
      '.auth-page a[href], .auth-page button, .auth-page input, .auth-page select, .auth-page textarea, .auth-page [role="button"]',
    );
    for (const node of nodes) {
      const el = node;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none")
        continue;
      // Skip nodes inside hidden (desktop/mobile) wrappers.
      if (el.closest("[hidden]")) continue;
      items.push({
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || el.getAttribute("aria-label") || el.getAttribute("id") || "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 40),
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
      });
    }
    items.sort((a, b) => Math.min(a.w, a.h) - Math.min(b.w, b.h));
    return items;
  });
}

async function clippedText(page) {
  return page.evaluate(() => {
    const clipped = [];
    const page_ = document.querySelector(".auth-page");
    if (!page_) return clipped;
    for (const el of page_.querySelectorAll("*")) {
      if (el.closest("svg")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const hasOwnText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && (n.textContent || "").trim().length > 0,
      );
      if (!hasOwnText) continue;
      const overflowHidden = ["hidden", "clip"].includes(cs.overflowX);
      const overflowsX = el.scrollWidth > el.clientWidth + 1;
      const overflowsY = el.scrollHeight > el.clientHeight + 1;
      if ((overflowHidden || cs.textOverflow === "ellipsis") && (overflowsX || overflowsY)) {
        clipped.push({
          tag: el.tagName.toLowerCase(),
          cls: el.className && typeof el.className === "string" ? el.className.slice(0, 40) : "",
          text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40),
          box: `${el.clientWidth}x${el.clientHeight}`,
          scroll: `${el.scrollWidth}x${el.scrollHeight}`,
        });
      }
    }
    return clipped;
  });
}

async function setVisualState(page, state) {
  await page.evaluate((next) => {
    const key = "accesspath:state:v5";
    let current = {};
    try {
      current = JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      current = {};
    }
    localStorage.setItem(key, JSON.stringify({ ...current, ...next }));
  }, state);
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForHydration(page);
  // Wait for the tile and form fade-in animations to finish before axe runs,
  // so contrast is checked on the settled colours, not a mid-fade opacity.
  await page
    .waitForFunction(
      () =>
        document
          .getAnimations()
          .every(
            (animation) =>
              animation.playState !== "running" ||
              animation.effect?.getComputedTiming().iterations === Infinity,
          ),
      undefined,
      { timeout: 10_000 },
    )
    .catch(() => {});
}

async function main() {
  const dbPath = freshDbPath("auth-wow");
  await seedDemoDb(dbPath);
  const server = await startServer(dbPath);
  const browser = await launchBrowser();
  const minTargets = { w: Infinity, h: Infinity, where: "" };
  const axeReport = {};
  const clippedReport = {};

  try {
    /* ------------------------------------------------------------------ */
    /* 1. Signed-out gate                                                  */
    /* ------------------------------------------------------------------ */
    const guestCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(guestCtx);
    const gatePage = await guestCtx.newPage();
    await gotoReady(gatePage, `${BASE_URL}/dashboard`);
    await gatePage.waitForSelector("[data-auth-gate]");
    await gatePage.waitForTimeout(3600);

    const gate = await gatePage.evaluate(() => ({
      heading: document.querySelector("#gate-heading")?.textContent?.replace(/\s+/g, " ").trim(),
      eyebrow: document
        .querySelector(".auth-gate-eyebrow")
        ?.textContent?.replace(/\s+/g, " ")
        .trim(),
      lead: document.querySelector(".auth-gate-lead")?.textContent?.replace(/\s+/g, " ").trim(),
      primaryHref: document
        .querySelector(".auth-gate-hero .auth-gate-primary")
        ?.getAttribute("href"),
      primaryText: document
        .querySelector(".auth-gate-hero .auth-gate-primary")
        ?.textContent?.trim(),
      secondaryHref: document
        .querySelector(".auth-gate-hero .auth-gate-secondary")
        ?.getAttribute("href"),
      secondaryText: document
        .querySelector(".auth-gate-hero .auth-gate-secondary")
        ?.textContent?.trim(),
      featureLinks: Array.from(document.querySelectorAll(".auth-gate-feature-link")).map((a) => ({
        text: a.querySelector("b")?.textContent?.trim(),
        href: a.getAttribute("href"),
      })),
      locks: Array.from(document.querySelectorAll(".auth-gate-lock")).map((el) =>
        el.textContent?.trim(),
      ),
      footer: document.querySelector(".auth-gate-footer")?.textContent?.replace(/\s+/g, " ").trim(),
      hasNeverAskLine: document.body.innerText.includes(
        "We never ask about your disability to sign in or create a profile.",
      ),
      chips: document.querySelectorAll(".auth-chip").length,
    }));
    check(
      "gate heading, eyebrow and lead copy match the design",
      gate.heading === "Your dashboard is waiting." &&
        gate.eyebrow === "CANDIDATE PORTAL" &&
        gate.lead ===
          "Sign in or create a profile to see your matches, saved jobs and applications. We will bring you straight back here.",
      `${gate.heading} | ${gate.eyebrow}`,
    );
    check(
      "gate primary button keeps redirect-back to the current page",
      gate.primaryText === "Sign in or create a profile" &&
        String(gate.primaryHref).includes("/login") &&
        String(gate.primaryHref).includes("redirect=%2Fdashboard"),
      `${gate.primaryText} -> ${gate.primaryHref}`,
    );
    check(
      "gate secondary button is Try without an account and points at /jobs",
      gate.secondaryText === "Try without an account" && gate.secondaryHref === "/jobs",
      `${gate.secondaryText} -> ${gate.secondaryHref}`,
    );
    check(
      "gate feature cards link to the five real routes",
      gate.featureLinks.length === 5 &&
        gate.featureLinks.every((l) => ["/jobs", "/welcome", "/resume-builder"].includes(l.href)),
      gate.featureLinks.map((l) => `${l.text}:${l.href}`).join(", "),
    );
    const routeStatuses = {};
    for (const href of new Set(gate.featureLinks.map((l) => l.href))) {
      const res = await gatePage.request.get(`${BASE_URL}${href}`, { maxRedirects: 5 });
      routeStatuses[href] = res.status();
    }
    check(
      "gate feature link routes answer with a page",
      Object.values(routeStatuses).every((s) => s < 400),
      JSON.stringify(routeStatuses),
    );
    check(
      "gate has three locked preview chips and the footer line",
      gate.locks.length === 3 &&
        gate.locks.join("|") ===
          "Sign in to see your matches|Sign in to see what you saved|Sign in to track applications" &&
        gate.footer ===
          "No account yet? You can still browse every job and its Accessibility Passport.",
      gate.footer,
    );
    check(
      "gate shows the three demo chips and no disability question",
      gate.chips === 3 && !gate.hasNeverAskLine,
    );

    const gateTargets = await targetSizes(gatePage);
    for (const t of gateTargets) {
      if (t.w < minTargets.w) {
        minTargets.w = t.w;
        minTargets.where = `gate width: ${t.tag} "${t.text}"`;
      }
      if (t.h < minTargets.h) {
        minTargets.h = t.h;
        minTargets.where = `gate height: ${t.tag} "${t.text}"`;
      }
    }
    check(
      "gate: every interactive element is at least 48x48",
      gateTargets.every((t) => t.w >= 48 && t.h >= 48),
      `smallest ${gateTargets
        .slice(0, 3)
        .map((t) => `${t.tag} ${t.w}x${t.h} "${t.text}"`)
        .join("; ")}`,
    );

    // Try without an account really browses jobs.
    await gatePage.locator(".auth-gate-hero .auth-gate-secondary").click();
    await gatePage.waitForURL(/\/jobs/, { timeout: 15_000 });
    await gatePage.waitForSelector('[data-job-card="true"]', { timeout: 15_000 });
    check(
      "Try without an account opens the public jobs list",
      gatePage.url().includes("/jobs") &&
        (await gatePage.locator('[data-job-card="true"]').count()) > 0,
    );

    // Axe on gate across the three themes.
    await gotoReady(gatePage, `${BASE_URL}/dashboard`);
    await gatePage.waitForSelector("[data-auth-gate]");
    const gateThemes = [
      ["Sand", { theme: "light", highContrast: false }],
      ["Midnight", { theme: "dark", highContrast: false }],
      ["Contrast", { theme: "dark", highContrast: true }],
    ];
    for (const [label, state] of gateThemes) {
      await setVisualState(gatePage, state);
      await gatePage.waitForTimeout(1200);
      const violations = await axeViolations(gatePage);
      axeReport[`gate-${label}`] = violations.length;
      check(
        `axe 0 violations: gate — ${label}`,
        violations.length === 0,
        violations.map((v) => `${v.id}(${v.nodes[0]?.target?.join(" ")})`).join(", "),
      );
    }

    // Contrast theme text contrast sample (7:1 claim check on key text pairs).
    const contrastPairs = await gatePage.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      function rgbOf(color) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = "#000000";
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
      }
      function lum(rgb) {
        const [r, g, b] = rgb.map((v) => {
          const c = v / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      function ratio(fg, bg) {
        const a = lum(rgbOf(fg));
        const b = lum(rgbOf(bg));
        const hi = Math.max(a, b);
        const lo = Math.min(a, b);
        return (hi + 0.05) / (lo + 0.05);
      }
      const sample = (sel, bgSel) => {
        const el = document.querySelector(sel);
        const bgEl = bgSel ? document.querySelector(bgSel) : el;
        if (!el || !bgEl) return null;
        const cs = getComputedStyle(el);
        let bg = getComputedStyle(bgEl).backgroundColor;
        if (bg === "rgba(0, 0, 0, 0)" || bg === "transparent") bg = "#000000";
        return Math.round(ratio(cs.color, bg) * 10) / 10;
      };
      return {
        body: sample(".auth-gate-footer", ".auth-page"),
        kicker: sample(".auth-gate-kicker", ".auth-page"),
        featureBody: sample(".auth-gate-feature-body", ".auth-gate-feature-link"),
      };
    });
    check(
      "Contrast theme text pairs are 7:1 or better",
      Object.values(contrastPairs).every((v) => typeof v === "number" && v >= 7),
      JSON.stringify(contrastPairs),
    );

    /* ------------------------------------------------------------------ */
    /* 2. Sign in                                                          */
    /* ------------------------------------------------------------------ */
    const userCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(userCtx);
    const page = await userCtx.newPage();
    await gotoReady(page, `${BASE_URL}/login`);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(3600);

    const signin = await page.evaluate(() => {
      const field = (id) => {
        const el = document.getElementById(id);
        const label = el?.id ? document.querySelector(`label[for="${id}"]`) : null;
        return {
          autocomplete: el?.getAttribute("autocomplete"),
          label: label?.textContent?.trim(),
          labelAbove:
            label && el
              ? label.getBoundingClientRect().bottom <= el.getBoundingClientRect().top + 12
              : false,
        };
      };
      const show = document.querySelector(".auth-show");
      return {
        heading: document.querySelector(".auth-title")?.textContent?.trim(),
        email: field("email"),
        password: field("password"),
        showText: show?.textContent?.trim(),
        showPressed: show?.getAttribute("aria-pressed"),
        tabs: Array.from(document.querySelectorAll(".auth-tab")).map((b) => ({
          text: b.textContent?.replace(/\s+/g, " ").trim(),
          pressed: b.getAttribute("aria-pressed"),
        })),
        passkey: document
          .querySelector(".auth-secondary-btn")
          ?.textContent?.replace(/\s+/g, " ")
          .trim(),
        forgot: Array.from(document.querySelectorAll(".auth-link")).some((a) =>
          a.textContent?.includes("Forgot password?"),
        ),
        submit: document.querySelector('button[type="submit"]')?.textContent?.trim(),
        note: document.querySelector(".auth-note")?.textContent?.replace(/\s+/g, " ").trim(),
        chips: document.querySelectorAll(".auth-chip").length,
        tiles: document.querySelectorAll(".auth-tile").length,
      };
    });
    check(
      "sign in heading, tab toggle and submit copy match the design",
      signin.heading === "Welcome back." &&
        signin.tabs[0]?.text === "User portal" &&
        signin.tabs[0]?.pressed === "true" &&
        signin.tabs[1]?.text === "Employer portal" &&
        signin.submit === "Sign in as user",
      `${signin.heading} | ${signin.submit}`,
    );
    check(
      "sign in fields have labels above them and right autocomplete values",
      signin.email.label === "Email address" &&
        signin.email.autocomplete === "username" &&
        signin.email.labelAbove &&
        signin.password.label === "Password" &&
        signin.password.autocomplete === "current-password" &&
        signin.password.labelAbove,
      JSON.stringify({ email: signin.email, password: signin.password }),
    );
    check(
      "sign in has Show password toggle with aria-pressed, Forgot password, passkey button and note",
      signin.showText === "Show" &&
        signin.showPressed === "false" &&
        signin.forgot &&
        signin.passkey === "Sign in with fingerprint" &&
        signin.note === "We never ask about your disability to sign in or create a profile.",
      `${signin.showText} pressed=${signin.showPressed}`,
    );
    check(
      "sign in shows the illustration chips and five feature tiles",
      signin.chips === 3 && signin.tiles === 5,
    );

    // Show/Hide toggles password type and aria-pressed.
    await page.fill("#password", "secret");
    await page.locator(".auth-show").click();
    const shown = await page.evaluate(() => ({
      type: document.getElementById("password")?.getAttribute("type"),
      pressed: document.querySelector(".auth-show")?.getAttribute("aria-pressed"),
      label: document.querySelector(".auth-show")?.getAttribute("aria-label"),
      text: document.querySelector(".auth-show")?.textContent?.trim(),
    }));
    await page.locator(".auth-show").click();
    const hidden = await page.evaluate(() =>
      document.getElementById("password")?.getAttribute("type"),
    );
    check(
      "Show/Hide password button switches type and aria-pressed",
      shown.type === "text" &&
        shown.pressed === "true" &&
        shown.label === "Hide password" &&
        shown.text === "Hide" &&
        hidden === "password",
      JSON.stringify(shown),
    );

    // Wrong password shows an error in words, linked with aria-describedby.
    await page.fill("#email", CREDENTIALS.candidate.email);
    await page.fill("#password", "WrongPassword999!");
    await page.locator('button[type="submit"]').click();
    await page.waitForSelector("#auth-error", { timeout: 10_000 });
    const wrong = await page.evaluate(() => {
      const err = document.getElementById("auth-error");
      const password = document.getElementById("password");
      return {
        text: err?.textContent?.replace(/\s+/g, " ").trim(),
        role: err?.getAttribute("role"),
        describedBy: password?.getAttribute("aria-describedby"),
        invalid: password?.getAttribute("aria-invalid"),
        nearPassword:
          err && password
            ? err.getBoundingClientRect().top - password.getBoundingClientRect().bottom
            : null,
      };
    });
    check(
      "wrong password shows an error in words next to the field, linked by aria-describedby",
      Boolean(wrong.text && /incorrect email, password, or portal/i.test(wrong.text)) &&
        wrong.role === "alert" &&
        wrong.describedBy === "auth-error" &&
        wrong.invalid === "true" &&
        wrong.nearPassword !== null &&
        wrong.nearPassword >= 0 &&
        wrong.nearPassword < 220,
      JSON.stringify(wrong),
    );

    // Keyboard-only sign in: move with Tab and type, then Enter on the submit button.
    await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
    await waitForHydration(page);
    await page.waitForSelector(".face-scan-btn");
    await page.waitForTimeout(3600);
    // Focus email by tabbing from the top of the page.
    let guard = 0;
    while (guard < 60) {
      await page.keyboard.press("Tab");
      const id = await page.evaluate(() => document.activeElement?.id ?? "");
      if (id === "email") break;
      guard += 1;
    }
    await page.keyboard.type(CREDENTIALS.candidate.email);
    await page.keyboard.press("Tab");
    // Skip the Show button if it gets focus, then land on the password field.
    let guardPass = 0;
    while (guardPass < 10) {
      const id = await page.evaluate(() => document.activeElement?.id ?? "");
      if (id === "password") break;
      await page.keyboard.press("Tab");
      guardPass += 1;
    }
    await page.keyboard.type(CREDENTIALS.candidate.password);
    let submitted = false;
    for (let i = 0; i < 20; i += 1) {
      await page.keyboard.press("Tab");
      const active = await page.evaluate(() => ({
        tag: document.activeElement?.tagName?.toLowerCase(),
        type: document.activeElement?.getAttribute("type"),
        text: document.activeElement?.textContent?.trim(),
      }));
      if (active.tag === "button" && active.type === "submit") {
        submitted = /Sign in as user/i.test(active.text || "");
        break;
      }
    }
    if (submitted) await page.keyboard.press("Enter");
    let signedIn = true;
    try {
      await page.waitForFunction(() => !window.location.pathname.startsWith("/login"), undefined, {
        timeout: 15_000,
      });
    } catch {
      signedIn = false;
    }
    check(
      "keyboard-only sign in reaches the dashboard",
      submitted && signedIn && new URL(page.url()).pathname === "/dashboard",
      `submit=${submitted} url=${page.url()}`,
    );
    await userCtx.close();

    // Redirect-back after sign in.
    const redirectCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(redirectCtx);
    const redirectPage = await redirectCtx.newPage();
    await gotoReady(redirectPage, `${BASE_URL}/login?role=candidate&redirect=%2Fsaved`);
    await redirectPage.waitForSelector(".face-scan-btn");
    await redirectPage.fill("#email", CREDENTIALS.candidate.email);
    await redirectPage.fill("#password", CREDENTIALS.candidate.password);
    await redirectPage.locator('button[type="submit"]').click();
    let redirected = true;
    try {
      await redirectPage.waitForURL(/\/saved/, { timeout: 15_000 });
    } catch {
      redirected = false;
    }
    check(
      "sign in returns to the page the visitor asked for",
      redirected && new URL(redirectPage.url()).pathname === "/saved",
      redirectPage.url(),
    );
    await redirectCtx.close();

    // Employer sign in.
    const employerCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(employerCtx);
    const employerPage = await employerCtx.newPage();
    await gotoReady(employerPage, `${BASE_URL}/login?role=employer`);
    await employerPage.waitForSelector(".face-scan-btn");
    await employerPage.waitForTimeout(800);
    await employerPage.fill("#email", CREDENTIALS.employer.email);
    await employerPage.fill("#password", CREDENTIALS.employer.password);
    const employerSubmit = await employerPage.evaluate(() => ({
      text: document.querySelector('button[type="submit"]')?.textContent?.trim(),
      pressed: Array.from(document.querySelectorAll(".auth-tab"))[1]?.getAttribute("aria-pressed"),
    }));
    await employerPage.locator('button[type="submit"]').click();
    let employerIn = true;
    try {
      await employerPage.waitForURL(/\/employer/, { timeout: 15_000 });
    } catch {
      employerIn = false;
    }
    check(
      "employer portal shows the employer tab selected and signs in to /employer",
      employerSubmit.pressed === "true" &&
        employerSubmit.text === "Sign in as employer" &&
        employerIn &&
        new URL(employerPage.url()).pathname.startsWith("/employer"),
      `${employerSubmit.text} -> ${employerPage.url()}`,
    );
    await employerCtx.close();

    /* ------------------------------------------------------------------ */
    /* 3. Sign up                                                          */
    /* ------------------------------------------------------------------ */
    const signupCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(signupCtx);
    const signupPage = await signupCtx.newPage();
    await gotoReady(signupPage, `${BASE_URL}/login`);
    await signupPage.waitForSelector(".face-scan-btn");
    await signupPage.waitForTimeout(800);
    await signupPage.getByRole("button", { name: "Create an account" }).click();
    await signupPage.waitForSelector("#full-name", { timeout: 10_000 });
    await signupPage.waitForTimeout(3600);
    const signup = await signupPage.evaluate(() => {
      const field = (id) => {
        const el = document.getElementById(id);
        const label = document.querySelector(`label[for="${id}"]`);
        return {
          label: label?.textContent?.trim(),
          autocomplete: el?.getAttribute("autocomplete"),
          type: el?.getAttribute("type"),
        };
      };
      return {
        heading: document.querySelector(".auth-title")?.textContent?.trim(),
        tabs: Array.from(document.querySelectorAll(".auth-tab")).map((b) =>
          b.textContent?.replace(/\s+/g, " ").trim(),
        ),
        fullName: field("full-name"),
        email: field("email"),
        password: field("password"),
        show: document.querySelector(".auth-show")?.getAttribute("aria-pressed"),
        submit: document.querySelector('button[type="submit"]')?.textContent?.trim(),
        switchText: document
          .querySelector(".auth-switch")
          ?.textContent?.replace(/\s+/g, " ")
          .trim(),
        note: document.querySelector(".auth-note")?.textContent?.replace(/\s+/g, " ").trim(),
        tiles: document.querySelectorAll(".auth-tile").length,
      };
    });
    check(
      "sign up heading, role toggle and fields match the design",
      signup.heading === "Create your profile." &&
        signup.tabs[0] === "Looking for work" &&
        signup.tabs[1] === "I'm hiring" &&
        signup.fullName.label === "Full name" &&
        signup.fullName.autocomplete === "name" &&
        signup.email.autocomplete === "email" &&
        signup.password.autocomplete === "new-password" &&
        signup.password.type === "password" &&
        signup.show === "false" &&
        signup.note === "We never ask about your disability to sign in or create a profile." &&
        signup.tiles === 5,
      `${signup.heading} | ${signup.submit}`,
    );
    await signupPage.getByRole("button", { name: "I'm hiring" }).click();
    const companyField = await signupPage.locator("#company-name").count();
    check("employer sign up keeps the existing required Company name field", companyField === 1);
    await signupPage.getByRole("button", { name: "Looking for work" }).click();

    const newEmail = `auth.wow.${Date.now()}@example.com`;
    await signupPage.fill("#full-name", "Auth Wow Tester");
    await signupPage.fill("#email", newEmail);
    await signupPage.fill("#password", "StrongPassword123!");
    await signupPage.getByRole("button", { name: /create candidate account/i }).click();
    let signedUp = true;
    try {
      await signupPage.waitForFunction(
        () => !window.location.pathname.startsWith("/login"),
        undefined,
        { timeout: 20_000 },
      );
    } catch {
      signedUp = false;
    }
    check("sign up creates a candidate account and leaves /login", signedUp, signupPage.url());

    // Sign up axe + targets in Sand.
    await gotoReady(signupPage, `${BASE_URL}/login?mode=register&role=candidate`);
    await signupPage.waitForSelector("#full-name");

    // Targets and axe for sign in (new context, signed out).
    const loginCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(loginCtx);
    const loginPage = await loginCtx.newPage();
    const surfaces = [
      ["signin", loginPage, `${BASE_URL}/login`],
      ["signup", signupPage, `${BASE_URL}/login?mode=register&role=candidate`],
    ];
    for (const [name, targetPage, url] of surfaces) {
      await gotoReady(targetPage, url);
      await targetPage.waitForTimeout(600);
      const targets = await targetSizes(targetPage);
      for (const t of targets) {
        if (t.w < minTargets.w) {
          minTargets.w = t.w;
          minTargets.where = `${name} width: ${t.tag} "${t.text}"`;
        }
        if (t.h < minTargets.h) {
          minTargets.h = t.h;
          minTargets.where = `${name} height: ${t.tag} "${t.text}"`;
        }
      }
      check(
        `${name}: every interactive element is at least 48x48`,
        targets.every((t) => t.w >= 48 && t.h >= 48),
        `smallest ${targets
          .slice(0, 3)
          .map((t) => `${t.tag} ${t.w}x${t.h} "${t.text}"`)
          .join("; ")}`,
      );
      for (const [label, state] of [
        ["Sand", { theme: "light", highContrast: false }],
        ["Midnight", { theme: "dark", highContrast: false }],
        ["Contrast", { theme: "dark", highContrast: true }],
      ]) {
        await setVisualState(targetPage, state);
        await targetPage.waitForTimeout(1200);
        const violations = await axeViolations(targetPage);
        axeReport[`${name}-${label}`] = violations.length;
        check(
          `axe 0 violations: ${name} — ${label}`,
          violations.length === 0,
          violations.map((v) => `${v.id}(${v.nodes[0]?.target?.join(" ")})`).join(", "),
        );
      }
      await setVisualState(targetPage, { theme: "light", highContrast: false });
    }
    await loginCtx.close();
    await signupCtx.close();

    // Focus ring check: 2px teal outline with offset on a focused control.
    const focusCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(focusCtx);
    const focusPage = await focusCtx.newPage();
    await gotoReady(focusPage, `${BASE_URL}/login`);
    await focusPage.waitForSelector(".face-scan-btn");
    await focusPage.waitForTimeout(800);
    await focusPage.keyboard.press("Tab");
    for (let i = 0; i < 40; i += 1) {
      const isEmail = await focusPage.evaluate(() => document.activeElement?.id === "email");
      if (isEmail) break;
      await focusPage.keyboard.press("Tab");
    }
    const ring = await focusPage.evaluate(() => {
      const box = document.querySelector(".auth-input-box");
      const input = document.getElementById("email");
      const cs = input ? getComputedStyle(input) : null;
      const bs = box ? getComputedStyle(box) : null;
      return {
        activeId: document.activeElement?.id,
        inputOutline: cs?.outline,
        boxOutline: bs?.outline,
        boxHas: box?.matches(":has(input:focus-visible)"),
      };
    });
    check(
      "keyboard focus shows a 2px teal ring with offset around the input",
      ring.activeId === "email" &&
        /2px solid/.test(ring.boxOutline || "") &&
        /2px/.test(ring.boxOutline || "") &&
        ring.boxOutline.includes("rgb(15, 118, 110)"),
      JSON.stringify(ring),
    );
    await focusCtx.close();

    /* ------------------------------------------------------------------ */
    /* 4. Mobile 390: no horizontal overflow, compact header, grid         */
    /* ------------------------------------------------------------------ */
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await prepare(mobileCtx);
    const mobilePage = await mobileCtx.newPage();
    const mobileChecks = [];
    for (const [label, url] of [
      ["gate", `${BASE_URL}/dashboard`],
      ["signin", `${BASE_URL}/login`],
      ["signup", `${BASE_URL}/login?mode=register&role=candidate`],
    ]) {
      await gotoReady(mobilePage, url);
      await mobilePage.waitForTimeout(1200);
      const m = await mobilePage.evaluate(() => {
        const header = document.querySelector("[data-site-header]");
        const compact = document.querySelector(".auth-mobile-head");
        const hero = document.querySelector(".auth-hero, .auth-gate-hero");
        const art = document.querySelector(".auth-scene, .auth-gate-art");
        const grid = document.querySelector(".auth-mobile-feature-grid");
        return {
          scrollW: document.documentElement.scrollWidth,
          innerW: window.innerWidth,
          globalHeaderHidden: header ? getComputedStyle(header).display === "none" : true,
          compactVisible: compact ? getComputedStyle(compact).display !== "none" : false,
          heroHidden: hero ? hero.getClientRects().length === 0 : true,
          artHidden: art ? !art.getClientRects().length : true,
          gridColumns: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
          workForMe: document
            .querySelector(".auth-work-for-me")
            ?.textContent?.replace(/\s+/g, " ")
            .trim(),
        };
      });
      mobileChecks.push({ label, ...m });
    }
    check(
      "390px: no horizontal overflow on gate, sign in and sign up",
      mobileChecks.every((m) => m.scrollW <= m.innerW),
      mobileChecks.map((m) => `${m.label}:${m.scrollW}/${m.innerW}`).join(", "),
    );
    check(
      "390px: compact dark header shows, global header and illustration hide, features use two columns",
      mobileChecks.every(
        (m) =>
          m.globalHeaderHidden &&
          m.compactVisible &&
          m.heroHidden &&
          m.artHidden &&
          m.gridColumns === 2 &&
          m.workForMe === "Work for me",
      ),
      JSON.stringify(mobileChecks),
    );

    // Work for me button opens the existing panel.
    await mobilePage.locator(".auth-work-for-me").first().click();
    const panelOpen = await mobilePage
      .getByRole("dialog")
      .first()
      .waitFor({ state: "visible", timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    check("mobile Work for me button opens the Make it work for you panel", panelOpen);
    if (panelOpen) {
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForTimeout(400);
    }

    // Targets on mobile sign in.
    await gotoReady(mobilePage, `${BASE_URL}/login`);
    await mobilePage.waitForTimeout(1000);
    const mobileTargets = await targetSizes(mobilePage);
    for (const t of mobileTargets) {
      if (t.w < minTargets.w) {
        minTargets.w = t.w;
        minTargets.where = `mobile width: ${t.tag} "${t.text}"`;
      }
      if (t.h < minTargets.h) {
        minTargets.h = t.h;
        minTargets.where = `mobile height: ${t.tag} "${t.text}"`;
      }
    }
    check(
      "390px sign in: every interactive element is at least 48x48",
      mobileTargets.every((t) => t.w >= 48 && t.h >= 48),
      `smallest ${mobileTargets
        .slice(0, 3)
        .map((t) => `${t.tag} ${t.w}x${t.h} "${t.text}"`)
        .join("; ")}`,
    );

    /* ------------------------------------------------------------------ */
    /* 5. Largest text size: no clipped text, no horizontal overflow       */
    /* ------------------------------------------------------------------ */
    const largeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(largeCtx);
    const largePage = await largeCtx.newPage();
    for (const [label, url, width] of [
      ["1440 gate", `${BASE_URL}/dashboard`, 1440],
      ["1440 signin", `${BASE_URL}/login`, 1440],
      ["1440 signup", `${BASE_URL}/login?mode=register&role=candidate`, 1440],
      ["390 gate", `${BASE_URL}/dashboard`, 390],
      ["390 signin", `${BASE_URL}/login`, 390],
      ["390 signup", `${BASE_URL}/login?mode=register&role=candidate`, 390],
    ]) {
      await largePage.setViewportSize({ width, height: 900 });
      await gotoReady(largePage, url);
      await setVisualState(largePage, { fontSize: "x-large", theme: "light", highContrast: false });
      await largePage.waitForTimeout(1200);
      const clipped = await clippedText(largePage);
      const overflowX = await largePage.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      clippedReport[label] = { clipped: clipped.length, samples: clipped.slice(0, 3), overflowX };
    }
    await setVisualState(largePage, { fontSize: "medium" });
    const anyClipped = Object.values(clippedReport).some((r) => r.clipped > 0 || r.overflowX);
    check(
      "largest text size: no clipped text and no horizontal overflow at 1440 and 390",
      !anyClipped,
      JSON.stringify(clippedReport),
    );
    await largeCtx.close();

    /* ------------------------------------------------------------------ */
    /* 6. Reduced motion: OS preference and the Stop animations setting    */
    /* ------------------------------------------------------------------ */
    const motionCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    await prepare(motionCtx);
    const motionPage = await motionCtx.newPage();
    await gotoReady(motionPage, `${BASE_URL}/login`);
    await motionPage.waitForSelector(".face-scan-btn");
    await motionPage.waitForTimeout(300);
    const reduced = await motionPage.evaluate(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { name: cs.animationName, duration: cs.animationDuration, opacity: cs.opacity };
      };
      const running = document
        .getAnimations()
        .filter((a) => a.effect?.target && a.effect.target.closest?.(".auth-page")).length;
      return {
        headline: pick(".auth-hero-title"),
        form: pick(".auth-form"),
        chip: pick(".auth-chip"),
        tile: pick(".auth-tile"),
        running,
      };
    });
    check(
      "prefers-reduced-motion: reduce: all auth animations are off and final state shows at once",
      reduced.running === 0 &&
        [reduced.headline, reduced.form, reduced.chip, reduced.tile].every(
          (item) => item && item.name === "none" && item.opacity === "1",
        ),
      JSON.stringify(reduced),
    );
    await motionCtx.close();

    const stopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await prepare(stopCtx);
    const stopPage = await stopCtx.newPage();
    await gotoReady(stopPage, `${BASE_URL}/login`);
    await stopPage.waitForSelector(".face-scan-btn");
    await setVisualState(stopPage, { motion: "reduced" });
    await stopPage.waitForTimeout(300);
    const stopped = await stopPage.evaluate(() => {
      const pick = (sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { name: cs.animationName, opacity: cs.opacity };
      };
      return {
        attr: document.documentElement.dataset.motion,
        headline: pick(".auth-hero-title"),
        chip: pick(".auth-chip"),
        form: pick(".auth-form"),
      };
    });
    check(
      "Stop animations setting: auth motion is off and content is visible at once",
      stopped.attr === "reduced" &&
        [stopped.headline, stopped.chip, stopped.form].every(
          (item) => item && item.name === "none" && item.opacity === "1",
        ),
      JSON.stringify(stopped),
    );
    await stopCtx.close();
  } finally {
    await browser.close();
    await stopServer(server);
  }

  const failed = results.filter((item) => !item.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  console.log(
    `SMALLEST TARGET: width ${minTargets.w}px, height ${minTargets.h}px (${minTargets.where})`,
  );
  console.log(`AXE: ${JSON.stringify(axeReport)}`);
  console.log(`TEXT SIZE: ${JSON.stringify(clippedReport)}`);
  if (failed.length) {
    console.log("Failed checks:");
    for (const item of failed) console.log(` - ${item.name} ${item.detail}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Auth wow e2e crashed:", error);
  process.exitCode = 1;
});
