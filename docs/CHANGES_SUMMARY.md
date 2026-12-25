# Nirbandha — Accessibility & Security Fixes Summary

**Branch:** `feature/accessibility-enhancements`  
**Scope:** 19 security & accuracy fixes (F1–F19) + 2 major accessibility product features (Interview Access Confirmation & Answer Freshness).  
**Verification:** `npm test` (30 files, 358 tests passing), `npm run typecheck` (0 errors), `npm run lint` (0 errors, 17 pre-existing warnings), `npm run build` (passed).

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

## 4. New Accessibility Features Built

### Feature 1 — Interview Access Confirmation (`c00c42c`, `ad10a37`)
- **What it is:** A private, per-item accommodation confirmation workflow between the candidate and the hiring employer once an application reaches the **Interview** stage.
- **Why we built it:** Candidates who request interview accommodations (like *live captions*, *ISL interpreter*, or *written chat questions*) previously had no way to know before the interview whether the employer actually arranged them. Showing *Pending* vs *Confirmed* vs *Cannot provide* prevents last-minute interview exclusion and builds real pre-interview trust without ever exposing private requests publicly or affecting match scores.
- **How we implemented it:**
  - **Additive Data Model (`src/lib/jobs.server.ts`, `src/lib/app-state.tsx`):** Added `accommodation_confirmations` (`TEXT NOT NULL DEFAULT '[]'`) to SQLite `job_applications` via safe `ALTER TABLE` and optional `accommodationConfirmations` on MongoDB documents. Legacy applications without this column read cleanly with shared items defaulting to `pending`.
  - **Strict Server Permissions (`src/lib/jobs.server.ts`, `src/lib/jobs.functions.ts`):** Added `updateInterviewAccommodations` / `updateInterviewAccommodationsHandler` with Zod validation. Only the job's owning employer can update; only works when `status === "Interview"` and for items where `shareAccommodations === true`; `cannot_provide` requires a plain-language reason (`note`) and supports an optional `alternative`. Private to that candidate and employer only.
  - **Accessible UI (`src/components/interview-accommodations.tsx`, `src/routes/employer.tsx`, `src/routes/applications.tsx`):** Built `EmployerInterviewAccommodations` and `CandidateInterviewAccommodations` using existing `surface-card`, `Button`, `Input`, `Textarea`, and `Badge` primitives. Statuses always pair an icon (`Clock`, `CheckCircle2`, `XCircle`) with clear text (`Pending`, `Confirmed (employer statement)`, `Cannot provide`) — never colour alone — with `aria-live="polite"` feedback.
  - **Tests (`tests/interview-accommodations.test.ts`):** 4 integration tests covering non-Interview status rejection, wrong employer, unshared items, unrequested items, invalid status, missing reason on `cannot_provide`, legacy empty rows, and owner/candidate visibility.

### Feature 2 — Accessibility Passport Answer Freshness (`5254e29`)
- **What it is:** Age tracking, staleness warnings (`Needs recheck`), candidate re-ask capability, and one-click employer reconfirmation for Accessibility Passport answers.
- **Why we built it:** Workplace accessibility changes over time (offices move, tools change, teams rotate). Showing an old employer statement from 8+ months ago without indicating its age can mislead disabled job seekers. Making answer age visible and allowing candidates to request a fresh check keeps the Passport honest without erasing the existing `Met` / `Not met` record.
- **How we implemented it:**
  - **Freshness Calculation (`src/lib/passport.ts`):** Added `DEFAULT_ANSWER_STALE_DAYS = 180` (configurable via `PASSPORT_ANSWER_STALE_DAYS`) and `getAnswerFreshness()` returning `{ ageDays, isStale, ageLabel }`. `buildPassport()` attaches `ageDays`, `ageLabel`, and `needsRecheck` while keeping `outcome` (`met` / `not_met` / `unknown`) unchanged.
  - **Server Re-ask & Reconfirm (`src/lib/passport.server.ts`):** Updated `requestAccessNeedHandler` so candidates can re-ask a need when the existing answer is stale (`ageDays > maxAgeDays`), while still blocking re-asks on fresh answers. Updated `getJobAccessDetailHandler` and `getEmployerAccessInsightsHandler` so stale re-asks surface in the employer inbox with `recheck: true` and `needsRecheck` / `ageLabel` on `answered` items.
  - **Accessible UI (`src/components/accessibility-passport.tsx`, `src/components/employer-access-dashboard.tsx`):** Shows answer date and age (`today`, `181 days ago`), a `"Needs recheck"` badge (`<Clock />` + text), an `"Ask to recheck"` button for candidates on stale answers, and a `"Reconfirm"` button for employers under **Answers on record** to refresh `answeredAt` to today.
  - **Tests (`tests/passport-freshness.test.ts`):** Boundary-date tests at 180 days (not stale) vs 181 days (stale), plus full server tests for rejecting fresh re-asks, allowing stale re-asks, surfacing in employer insights, and clearing staleness on reconfirm.

---

## 5. Useful Commands for Testing / Setup

```bash
# Run all checks
npm test
npm run typecheck
npm run lint
npm run build

# Verify first local admin email (F5)
npm run verify-admin -- your-admin@example.com
```
