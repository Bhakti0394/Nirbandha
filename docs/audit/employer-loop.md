# Phase 0 audit — employer-to-candidate loop

Scope: the `job-detail` branch (the latest merged UI branch; `jobs-visual` does not exist).
Read-only audit. No code was changed in this phase.

## 1. Employer login, routes and job storage

- **Login** (`src/routes/login.tsx`, `src/lib/auth.server.ts`, `src/lib/auth-context.tsx`)
  - Cookie session (`ableo_session`) backed by SQLite (`users`, `sessions`) or MongoDB Atlas
    (`users`, `sessions`). Password hash is `scrypt` with a per-user salt.
  - Portal tabs: `User portal` (candidate) and `Employer portal` (employer). Email + password, or
    passkey. `registerAccountHandler` creates employer accounts with `employer_status = pending`.
  - An employer must be `approved` before `createJobHandler`, `updateJobHandler` and
    `publishJobHandler` allow writes (`employerWriteBlock`). Admins bypass this. Admin approval is on
    `/employer` (`EmployerApprovals`).
  - Demo employer accounts seeded by `src/lib/demo-seed.server.ts` have an unusable password
    (`"0".repeat(128)`), so they cannot be used to log in for a live demo.
- **Routes that exist today**
  - `/employer` — one page with the post-job form, "Your posted jobs", applicants, admin approvals
    and the access dashboard.
  - `/jobs` — search, filters, sort, job cards.
  - `/jobs/$jobId` — job detail with header card, verdict bar, Passport card, About, Accessibility
    details, Prepare to apply, and the old Ask-the-employer dialog.
  - `/login`, `/profile`, `/applications`, `/saved`, `/dashboard`, `/resume-builder`,
    `/resume-match`, `/apply/$jobId`, `/privacy`, `/welcome`, `/`.
- **How jobs are stored**
  - One table/collection: `employer_jobs`. SQLite columns: `id, employer_id, title, company,
    description, work_details, location, work_mode, employment_type, experience_level, skills,
    salary_range, accessibility_features, inclusion_features, application_url, status,
    created_at, updated_at`. MongoDB uses the same names in camelCase.
  - **Employer-posted jobs**: written by `createJobHandler` / `updateJobHandler` (status `draft` |
    `published` | `closed`). `listPublicJobsHandler` and `getPublicJobHandler` return only
    `status = published` jobs whose employer is `approved`. They are mapped to the client `Job`
    type by `employerJobToJob` (`source: "employer"`).
  - **Sample listings**: also stored in `employer_jobs` with ids `demo-job-*` and
    `sample = true` (`src/lib/demo-seed.server.ts`). They are labelled "Sample listing".
  - **Static bundle rows** (`JOBS` in `src/lib/jobs-data.ts`, ids `j1..j39`, `tf-mum-*`): used
    only as a local fallback/reference; `/jobs` filters to `source === "employer"`. Web-search
    results (`src/lib/web-search.*`, labelled "From the web: no access information") are opt-in
    and rendered separately.
- **How Jobs and Job detail read them**
  - `AppStateProvider` (`src/lib/app-state.tsx`) calls `listPublicJobs` once on mount and maps
    rows with `employerJobToJob`. `/jobs` builds one list from `allJobs.filter(source ===
    "employer")`, de-duplicates, filters and sorts with `filterJobs` / `sortJobs` (best fit rule:
    fewest not-met, then most met, then newest; unknown never hides a job).
  - `/jobs/$jobId` loader checks the static `getJob(id)` first, then calls `getPublicJob`. The
    component prefers `findJob(jobId)` from app state and falls back to the loader result.
  - The Accessibility Passport is `buildPassport(needs, job)` in `src/lib/passport.ts`. It reads
    `job.accessAnswers` (old per-need employer answers), the listing work mode, then
    `job.access`. Shared UI: `buildPassport`, `StatusChip`, `AccessStrip`, monogram tile helpers
    (`src/lib/job-card-view.ts`), fit ring (`fitRingValue`).

## 2. What exists for "Ask the employer" today

- **Storage**: `job_access_requests` (one row per job + need + candidate, optional question text)
  and `job_access_answers` (one row per job + need, `status met | not_met`, `source` text,
  `answered_at`), plus `job_access_answer_votes` for applied-candidate confirmations.
- **UI**: `AskEmployerDialog` (`src/components/job-detail/ask-employer-dialog.tsx`) opens from the
  verdict bar, Passport card, Accessibility details and mobile bar. It asks about one or more
  saved needs at once. There is no public thread, no candidate-authored question text shown in
  the UI, no "Waiting for the employer" state, no answer text in the job page, and the answer
  only appears after a manual reload because the job page does not poll.
- **Employer side**: `EmployerAccessDashboard` (`/employer`) lists grouped requests and offers
  "We provide this / We do not provide this" answers through `answerAccessNeed`. There is no
  dedicated inbox page, no counters, no filters, no draft, no "What does this mean for the
  Passport?" choice, no accuracy confirmation, no authorization badge, no report action, and no
  rate limiting or content moderation.
- **Missing entirely**: the `AccessStatement` model (`yes | no | not_sure` + note + origin +
  statedBy + statedAt + questionId), the `Question` / `Answer` model, public Q&A thread,
  "Something else" questions, source labels "Employer statement" / "Employer answered",
  accessibility statement editing with `statedAt` refresh, live updates, employer "Post a job"
  3-step page, "My jobs", "Questions" nav item with badge, and a runnable demo seed with
  usable credentials.

## 3. Is the seeker side connected to the same job store the employer writes to?

Yes for listing data: `/jobs` and `/jobs/$jobId` read `listPublicJobs` / `getPublicJob`, which
read `employer_jobs` — the same store `createJobHandler` / `updateJobHandler` write to. Sample
listings come from the same table. The places that are **not** connected today:

1. `AppStateProvider` loads public jobs once. A job published (or unpublished/closed) after the
   page opens does not appear/disappear until a reload.
2. `/jobs/$jobId` picks `findJob(jobId)` from the one-time app-state list first, so it can show a
   stale snapshot even if the loader returned a fresher job.
3. Employer answers (`answerAccessNeed`) are read by `getJobAccessDetail` only when the job page
   loads (`useJobAccess`). An open candidate page never sees a new answer without a reload.
4. The employer `/employer` portal's "Your posted jobs" list has no question count per job, and
   the header has no Questions nav item or badge.
5. The old ask flow (`requestAccessNeed`) is per-need and accepted only signed-in candidates;
   there is no public thread endpoint that signed-out visitors can read.
6. The demo seed creates sample rows and an unusable-password candidate, so there is no
   login-able "Pixelmint Design" / "komal" pair for a two-browser demo, and `reset-demo` only
   cleans rows (it does not restore the loop state).

## 4. Phase status

| Phase | Status before this work | Notes |
| --- | --- | --- |
| 1 — Data model | **Missing** | Old `job_access_answers` exists; no `AccessStatement`, `Question`, `Answer`; `buildPassport` reads old answers only. |
| 2 — Employer post a job | **Partial** | One-page old form on `/employer` with checkboxes; no 3-step flow, no Yes/No/Not sure + note, no preview card, no autosave draft, no "My jobs" page, no "Posted by the employer" tag. |
| 3 — Candidate view connected | **Partial** | Jobs/detail read the same store; Passport works; old dialog exists. Missing public Q&A section, composer with "Something else", thread, live Passport update label, signed-out read with sign-in prompt, scroll-to-composer. |
| 4 — Employer questions inbox | **Partial (old dashboard only)** | Old grouped request list exists; no inbox page, badges, counters, filters, job selector, draft, outcome choice, live preview sentence, accuracy checkbox, transactional publish, authz tests, privacy test, rate limit, profanity/link filter, report button. |
| 5 — Live updates | **Missing** | No polling/SSE, no focus refetch, no aria-live announcements. |
| 6 — Demo readiness | **Partial** | Sample seeding is idempotent; `reset-demo` exists. Missing loop seed, usable demo accounts, `seed:demo`, `docs/DEMO.md`. |
| 7 — Tests and quality | **Partial** | Vitest suite (30 files), existing job/Passport tests. Missing loop unit/API tests, Playwright two-context e2e, axe checks on the new pages, mobile checks, USER-GUIDE and README updates. |

## 5. Constraints confirmed

- Hand/eye paths (`src/lib/gestures`, `src/lib/eye-tracking`, `hand-gesture-indicator`,
  `eye-gaze-overlay`, `eye-tracking-calibration`, `gaze-lab`, `eye-tracking-settings`,
  `gesture-settings`) are untouched.
- `buildPassport`, `StatusChip`, `AccessStrip`, monogram tile and fit ring stay the single
  source for all Passport numbers.
- Resume Builder (`/resume-builder`) and employer login (`/login` + `/employer`) keep working.
- Existing adapters: SQLite (default) and MongoDB Atlas (`MONGODB_URI`). Existing tables use
  snake_case in SQLite and camelCase in MongoDB; new tables follow the same rule.
