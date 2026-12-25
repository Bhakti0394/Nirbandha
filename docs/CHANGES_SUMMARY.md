# Nirbandha — Accessibility & Security Fixes Summary

**Branch:** `feature/accessibility-enhancements`  
**Total Fixes:** 19 findings (F1–F19), committed one per fix + formatting cleanup.  
**Verification:** `npm test` (28 files, 352 tests passing), `npm run typecheck` (0 errors), `npm run lint` (0 errors, 17 pre-existing warnings), `npm run build` (passed).

---

## 1. Demo & UX Accuracy Fixes

| ID | Problem | What We Changed | Where (Files & Commit) |
| --- | --- | --- | --- |
| **F16** | `callAI` had `gemini-2.5-flash` hardcoded (retired Dec 1, 2026). | Added `getGeminiModel()` reading `GEMINI_MODEL` env var with default `gemini-3.8-flash`. Fallback without API key still works. | `src/lib/ai.functions.ts`, `.env.example`, `tests/ai.test.ts` (`b974cd8`) |
| **F15** | MediaPipe hand WASM CDN URL used `@0.10.21` while `@mediapipe/tasks-vision` is `1.0.1`. | Updated `hand-landmarker-wrapper.ts` to load `@1.0.1/wasm` first with `0.10.21` fallback (matching `face-landmarker-wrapper.ts`). | `src/lib/gestures/hand-landmarker-wrapper.ts` (`431604c`) |
| **F10** | Demo seed inserted fake candidate applications, feedback, and answer votes that looked like real confirmations. | Removed `demo-app-*`, `demo-fb-*`, and `demo-vote-1` from seeding and added a visible **"Demo data"** badge on `demo-job-*` listings. | `src/lib/demo-seed.server.ts`, `src/components/job-card.tsx`, `src/routes/jobs.$jobId.tsx`, `tests/demo-seed.test.ts` (`ffc1b28`) |
| **F11** | Sample jobs used real company names (Tata Tele, Standard Chartered, Wipro, FreshWorks, AI4Bharat, ThoughtWorks, Oracle, BarrierBreak, Accenture, Swiggy). | Replaced them with fictional company names consistently while keeping all job IDs unchanged. | `src/lib/jobs-data.ts`, `src/lib/locations.ts`, `src/lib/demo-seed.server.ts` (`278292f`) |
| **F8** | A clean automated page audit alone elevated `jobTrust` to level 4, overriding people-based trust (levels 0–3). | Kept levels 0–3 strictly based on employer claims/answers and candidate confirmations, and displayed page-check status as a separate badge. | `src/lib/passport.ts`, `src/components/job-trust.tsx`, `tests/passport.test.ts` (`99954a0`) |
| **F2** | `submitFeedbackHandler` trusted `company` sent by the client. | Derived `company` server-side from the job (`employer_jobs` / `JOBS`) the candidate actually applied to. | `src/lib/feedback.server.ts`, `tests/feedback.test.ts` (`96bf067`) |
| **F3** | `confirmationsFor` and public job decoration counted negative feedback (e.g. 1-star ratings) as candidate confirmations. | Added `isPositiveFeedbackRatings()` (requires >= 1 rating, average >= 3.5, and no category rating <= 2) to count only positive confirmations. | `src/lib/passport.ts`, `src/lib/passport.server.ts`, `src/lib/jobs.server.ts`, `tests/passport.test.ts` (`69e414a`) |
| **F12** | `explainJobMatch` fallback claimed unchecked facts (e.g. "work mode matches expectations", "employers like X provide..."). | Replaced fallback with `buildFallbackMatchExplanation()` built strictly from the input data (`matchScore`, `matchedSkills`, `missingSkills`, `workPreference` vs `jobWorkMode`). | `src/lib/ai.functions.ts`, `tests/ai.test.ts` (`e2989fa`) |
| **F13** | `before-you-apply.tsx` always showed "You're a strong match" and "matches your preference" without checking. | Show "You're a strong match" only when `matchScore >= 70 && matched.length > 0`, and check `profile.workPreference` against `job.workMode` before showing work-mode match. | `src/components/before-you-apply.tsx` (`4c947d0`) |

---

## 2. Security & Auth Fixes (Before Public URL)

| ID | Problem | What We Changed | Where (Files & Commit) |
| --- | --- | --- | --- |
| **F1** | Email verification used `Math.random()`, had no attempt or resend limit, and auto-created a session on verify. | Used `crypto.randomInt`, enforced max 5 attempts per code and 60s resend cooldown, and stopped auto-creating sessions on verify (user signs in after verifying). | `src/lib/auth.server.ts`, `src/routes/login.tsx`, `tests/auth.test.ts` (`6230e85`) |
| **F5** | `isUserAdmin` granted admin access without checking if the user's email was verified. | Required `emailVerified` / `email_verified` in `isUserAdmin`, and added `npm run verify-admin -- <email>` for verifying the first local admin. | `src/lib/auth.server.ts`, `scripts/verify-admin.mjs`, `package.json`, `tests/auth.test.ts` (`0545b7e`) |
| **F4** | `createJobHandler` and `updateJobHandler` accepted free-text `company` from the client. | Bound `company` to the approved employer's `companyName` on create and update (admins exempt). | `src/lib/jobs.server.ts`, `tests/jobs.test.ts` (`e05bfc8`) |
| **F6** | WebAuthn origin helpers (`webAuthnOrigins`, `getExpectedOrigins`) trusted request `origin`/`host` headers and `clientOrigin`. | Restricted expected origins to configured `WEBAUTHN_ORIGIN` / `APP_URL`, allowing `localhost`/`127.0.0.1` only outside production. | `src/lib/auth.server.ts`, `src/lib/webauthn.server.ts`, `tests/biometrics.test.ts` (`2833245`) |
| **F7** | `sendApplicationNotification` interpolated `jobTitle`, `company`, `candidateName`, and `createdAt` directly into email HTML. | Added `escapeHtml()` and escaped all dynamic values inside the notification email HTML. | `src/lib/jobs.server.ts`, `tests/jobs.test.ts` (`4db0829`) |
| **F9** | SSRF guard (`privateHost` / `safeFetchHtml`) missed IPv4-mapped IPv6, unique-local/link-local IPv6, and DNS-resolved private IPs (including redirects). | Blocked IPv4-mapped (`::ffff:...`), ULA (`fc00::/7`), link-local (`fe80::/10`), and added `dns.lookup` private-IP checks before every fetch hop. | `src/lib/passport.server.ts`, `tests/passport.test.ts` (`356501f`) |

---

## 3. Additional Fixes

| ID | Problem | What We Changed | Where (Files & Commit) |
| --- | --- | --- | --- |
| **F14** | Pronouns and legal-name consent toggles in `application-wizard.tsx` never reached the server or employer. | Implemented explicit opt-in consent (`sharePronouns`, `shareLegalName`) end-to-end from wizard payload to DB (`job_applications`) and employer view (`employer.tsx`), stripped unless explicitly shared. | `src/components/application-wizard.tsx`, `src/lib/jobs.functions.ts`, `src/lib/jobs.server.ts`, `src/routes/employer.tsx`, `tests/jobs.test.ts` (`29d7500`) |
| **F17** | `careerTokens` in `matching.ts` used substring `.includes()`, causing false matches (e.g. `java` matching `javascript`). | Changed to whole-word matching (`targetWords.has(t)`). | `src/lib/matching.ts`, `tests/matching.test.ts` (`bae3260`) |
| **F18** | `pendingQuestions` subtracted total answers from total requests instead of counting unanswered needs. | Added `countUnansweredNeeds()` to count distinct requested needs not yet answered. | `src/lib/passport.server.ts`, `tests/passport.test.ts` (`abec816`) |
| **F19** | `mailer.server.ts` returned `sent: true` with console fallback even in production when `RESEND_API_KEY` was missing. | Failed with `sent: false, provider: "none"` in `NODE_ENV === "production"` when `RESEND_API_KEY` is unset; kept console fallback in dev/test. | `src/lib/mailer.server.ts`, `tests/mailer.test.ts` (`42204db`) |

---

## 4. Useful Commands for Testing / Setup

```bash
# Run all checks
npm test
npm run typecheck
npm run lint
npm run build

# Verify first local admin email (F5)
npm run verify-admin -- your-admin@example.com
```
