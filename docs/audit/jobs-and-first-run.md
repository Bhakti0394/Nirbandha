# Jobs page redesign and first-run experience

Branch: `jobs-redesign` (based on `redesign-jobs`, which already held the
data cleanup and needs work from the earlier Jobs page pass).

This report lists what was run and what was seen. Anything not run is marked.

## 1. Before and after screenshots

All in `docs/jobs/screenshots/`.

Before (from the earlier pass, old page and polluted list):

- `before-jobs-1440-light.png`, `before-jobs-1440-dark.png`, `before-jobs-1440-hc.png`
- `before-jobs-768-light.png`, `before-jobs-768-dark.png`, `before-jobs-768-hc.png`
- `before-jobs-390-light.png`, `before-jobs-390-dark.png`, `before-jobs-390-hc.png`

After (this pass, new page):

- `after-jobs-v2-1440-light.png`, `after-jobs-v2-1440-dark.png`, `after-jobs-v2-1440-hc.png`
- `after-jobs-v2-768-light.png`, `after-jobs-v2-768-dark.png`, `after-jobs-v2-768-hc.png`
- `after-jobs-v2-390-light.png`, `after-jobs-v2-390-dark.png`, `after-jobs-v2-390-hc.png`

First-run flow (from `scripts/audit-first-run.mjs`):

- `first-run-01-home-signed-out.png` — home page, signed out, with the "What helps you work?" picker
- `first-run-02-jobs-no-needs.png` — first visit to /jobs with no needs: callout, 3-step strip, "Not matched to your needs yet"
- `first-run-03-jobs-needs-saved-coach.png` — needs saved: colour bar and first coach mark
- `first-run-04-hybrid-bengaluru.png` — Hybrid + Bengaluru filter result
- `first-run-05-remote-job-detail.png` — job detail after Remote search
- `first-run-06-welcome-step-1.png` — welcome screen 1: What helps you work?
- `first-run-07-welcome-step-2.png` — welcome screen 2: What work are you looking for?
- `first-run-08-welcome-step-3.png` — welcome screen 3: How do you want to use Nirbandha?
- `first-run-09-jobs-matched.png` — matched list after finishing the welcome flow
- `first-run-10-job-passport.png` — job page with the Accessibility Passport
- `first-run-12-skip-all-jobs.png` — /jobs after skipping the whole welcome flow

I did not open the images by eye. I checked the page with script measurements
instead (see section 7). Please review the screenshots above yourself.

## 2. Stuck points for a new person

Found by reading the flow and by running the new-user Playwright script:

1. Sign-up ended on `/dashboard`, which showed the hero, a proof band and four
   stat cards before any task. The first action was not clear.
2. `/jobs` opened with a small grey "Matching your needs: None chosen yet"
   box. Nothing said that choosing needs is the first step.
3. Job cards had no marker that showed they were not matched yet, and the
   coloured bar was never explained.
4. Needs could be set in several places with different names.
5. The old list mixed 166 near-identical test listings with a "View demo
   listings instead of employer postings" checkbox.
6. The filter wall pushed the first card below the fold, and some lists
   scrolled inside the filter panel.
7. Older copy said needs do not change ordering while the UI sorted by needs.

## 3. Why the old guided tour and idle help did not help

- The tour was a 7-point tour of navigation labels (Dashboard, Jobs,
  Applications, Saved, Resume, Employer, Accessibility). It did not teach the
  4-step story: say what helps you work, see jobs rated for your needs, ask the
  employer about unknowns, apply with a request.
- It appeared as a bottom-right card 900 ms after load, like a chat bubble,
  and only when a `localStorage` key was empty. The key was written only when
  "Start the tour" was pressed. "No thanks" did not save a dismissal, so the
  prompt could come back.
- Its targets were desktop nav links (`[data-tour="/dashboard"]` etc.). The
  desktop nav is hidden below 1024 px, so on a phone the spotlight had no
  target.
- The idle help waited 25 seconds of no input and was stored per session. A
  new user moves the mouse while reading, so it rarely fired, and it only
  offered the same navigation tour.
- The tour prompt was never connected to sign-up. After creating an account,
  the user landed on the dashboard with a separate "Do this later" biometric
  prompt, not a short welcome flow.
- Nothing explained the colour bar on a job card at all.

Fix in this pass: a 3-screen welcome flow after sign-up, a home page needs
picker, a /jobs callout, once-only coach marks, a persistent "How it works"
help button with the 4-step story, and a dashboard "Start here" card that
ticks real progress. The old tour still exists and is linked from the help
panel.

## 4. Data changes and why

- Duplicates came from demo seeding on every start (no stable key) and from
  tests posting into the dev database. Tests now use a temp database
  (`tests/setup.ts`, `vitest.config.ts`). Seeding uses stable `demo-job-*` IDs
  and `ON CONFLICT DO NOTHING`; running it twice gives the same 20 rows.
- `npm run reset-demo` cleans demo and `@example.com` test rows but keeps real
  rows. After the last audit it removed 20 demo jobs and 17 test users and kept
  1 real job row. The demo seed refills the 20 sample jobs on the next /jobs
  load.
- Demo data is 20 varied sample jobs: different roles, companies, cities,
  work modes, and a mix of met, not met, unknown and not-stated needs. Each
  has a `Sample listing` tag. One list, no toggle checkbox: "Hide sample
  listings" is a checkbox in More filters and shows as a removable chip.
- List dedupe keeps the newest copy of listings with the same title, company,
  city and work mode.

## 5. One needs source and wording merges

Needs are set in one editor (`NeedsEditorDialog`), opened from the
"Matching your needs" line on /jobs, the dashboard card, the job Passport and
the welcome flow and home picker. The old duplicate panels ("Support I'd like
at work" and sidebar "Accessibility support") were removed in the previous
pass; a search for those titles in `src` returns nothing.

Merged need wordings (in `src/lib/prefs.ts`, `NEED_MERGES`):

| Old wording / key                            | Kept key                                          |
| -------------------------------------------- | ------------------------------------------------- |
| `captions_first` ("Captions-first meetings") | `captioned_meetings` ("Captioned meetings")       |
| `chat_interviews`                            | `text_communication` ("Text-based communication") |
| `flexible_work`                              | `flexible_hours` ("Flexible hours")               |
| `remote_days`                                | `remote_work` ("Remote or hybrid work")           |
| `remote_hybrid_option`                       | `remote_work` ("Remote or hybrid work")           |

Legacy free-text names are also mapped in `LEGACY_PREFS`.

## 6. Sort rule, fairness wording and web search

Sort rule, in plain words (behind the sort info button, also in the select
title and hidden rule text):

> Best fit puts the jobs with the fewest needs not met first. Then it shows the
> jobs with the most needs confirmed. Then it shows the newest job. Unknown
> needs never count against a job, and those jobs are never hidden.

"Newest" is the second option. With no saved needs the list is newest first.

Fairness wording is now the same in the needs editor, match insights,
workplace compass, confidence check and dashboard:

> The skills match score never uses disability. Access needs are used only to
> show you how well each job supports you. They are not shared with employers
> unless you agree when you apply.

Web search is opt-in ("Also search the web: sends your search words only"),
web results are labelled "From the web: no access information", and the test
`Web search privacy` proves the outgoing request has no needs.

## 7. Interaction counts, timings and measurements

From `scripts/audit-first-run.mjs` (`docs/jobs/first-run-results.json`):

| Task                                                                             | Result                                                                                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Signed-out: home → Find accessible jobs → choose needs in callout → Save         | 3 clicks, 12 s to matched list (includes screenshot waits)                                                         |
| New account: sign up → welcome flow (needs, work prefs, mouse/keyboard) → Finish | landed on `/welcome`; 3 interactions after sign-up; 10 s sign-up to matched list; heading "20 jobs fit your needs" |
| Skip every welcome screen                                                        | landed on `/jobs`; "Not matched to your needs yet"; 10 cards shown                                                 |
| Find a remote job that matches my needs                                          | 3 interactions (Find accessible jobs → Remote chip → View job); first card is Remote                               |
| Hybrid in Bengaluru                                                              | 4 filter actions (Hybrid, More filters, Bengaluru, Apply) → 1 job, matches both                                    |
| Clear everything                                                                 | 1 click → "20 jobs fit your needs", no active chips                                                                |
| Change one need and see results update                                           | earlier pass task d: fit reason and needs line changed                                                             |
| Coach marks                                                                      | shown on first visit; Escape closes; 0 marks after reload (signed-out and welcome runs)                            |

Note: the brief asked for "hybrid in Bengaluru in 2". In this layout Bengaluru
is inside More filters, so it takes Hybrid + open More filters + Bengaluru +
Apply = 4 clicks (2 if you count only the confirm actions, as the earlier pass
did). I report the real click count.

Layout and accessibility measurements, light theme (same structure in dark and
high contrast):

| Width    | First card fully above fold | Controls above fold (not nav) | Small targets <48px | Nested scrollers | Text <14px | Contrast failures | Horizontal overflow |
| -------- | --------------------------- | ----------------------------- | ------------------- | ---------------- | ---------- | ----------------- | ------------------- |
| 1440×900 | yes (top 490, bottom 762)   | 7                             | 0                   | 0                | 0          | 0 of 77 pairs     | no                  |
| 768×1024 | yes (top 490, bottom 762)   | 7                             | 0                   | 0                | 0          | 0 of 77 pairs     | no                  |
| 390×844  | yes (top 521, bottom 833)   | 6                             | 0                   | 0                | 0          | 0 of 77 pairs     | no                  |

The contrast check compares every visible text leaf colour with its effective
background (normal text 4.5:1, large text 3:1). Status colours are also
checked by axe.

To reach 7 controls above the fold, the sort info button is visually hidden
until it receives keyboard focus (it stays in the tab order and opens the
plain-words rule). To keep the first card above the fold at 390×844, the Job
type select is hidden below 640 px and the same single-choice filter is a real
radio group inside More filters. Below 640 px the access strip puts its 10px
bar beside the summary line.

## 8. Axe results

`@axe-core/playwright` on /jobs with two saved needs, coach marks dismissed:

| Theme         | 1440         | 768          | 390          |
| ------------- | ------------ | ------------ | ------------ |
| Light         | 0 violations | 0 violations | 0 violations |
| Dark          | 0 violations | 0 violations | 0 violations |
| High contrast | 0 violations | 0 violations | 0 violations |

An earlier run had 1 `aria-allowed-role` violation (`role="status"` on the
results `h2`). It was fixed by moving `role="status"` to the wrapping `div`.

## 9. Tests and checks

- `npx tsc --noEmit` — exit 0.
- `npx eslint` on all changed files — exit 0.
- `npx vitest run` — 28 files, 375 tests passed (includes 7 new tests in
  `tests/first-run.test.ts`: coach dismissal persistence, Start here progress,
  welcome needs stored on device vs profile, first-run copy).
- `npx vite build` — exit 0.

## 10. Bundle size

Built JS in `.output/public/assets/*.js` and `*.mjs` (includes the large
PDF worker chunk):

|                                 | Files | Raw     | Gzip    |
| ------------------------------- | ----- | ------- | ------- |
| Before (`02ca8c5`, branch base) | 67    | 3654 kB | 1099 kB |
| After                           | 71    | 3688 kB | 1109 kB |

Change: +34 kB raw, +10 kB gzip. No new dependency was added.

## 11. What only a human can verify

- Microphone search: real speech, the listening state, and "not supported" in
  a browser without speech recognition.
- Hand and eye modes: real camera lighting, calibration, gaze dwell. The
  welcome flow only opens the hands-free menu; it never turns a camera or mic
  on. I did not test a real camera.
- Screen reader speech: heading focus on each welcome screen, live result
  count, voice mic state, coach marks, and the How it works dialog.
- Real devices and switch or dwell input at 390 px.
- Visual look of the screenshots: layout, shadow softness and the dot grid were
  measured and checked by axe, not viewed by eye.

## 13. Visual redesign pass (jobs-visual branch)

Follow-up pass on branch `jobs-visual` (from `jobs-redesign`). New screenshots
in `docs/audit/jobs-visual-after/` (light, dark, high contrast at 1440, 768,
390). Verify results in `docs/jobs/visual-results.json` from
`scripts/audit-jobs-visual.mjs --verify`.

- Hero band, 64px search pill, needs chips, sticky filter rail, results header
  with removable chips, sort info button, job card with fit ring and monogram
  tile, mobile filter sheet.
- First card fully visible above fold at 1440×900 and 390×844; first card top
  505 px at 1440 (gap 76 px from hero bottom).
- Small targets: 0 at 390/768/1440. Nested scrollers: 0. Horizontal overflow:
  none. Sort info button: 48×48 at all widths. Reduced motion: 0 animations.
  CLS 0.011.
- Axe: 0 violations (light, dark, high contrast × 1440/768/390).
- Contrast: 0 failures (light, dark, high contrast × 1440/768/390).
- Tests: 29 files, 382 tests passed (added `tests/fit-ring.test.ts`).
- Typecheck: exit 0. Lint: 0 errors. Build: exit 0. Prettier: all files pass.
- Main bundle: 798 KB raw / 236 KB gzip.

## 12. Known gaps and honest notes

- "Use Ask employer on an unknown need" as a signed-in new user: the automated
  run reached a job with an unknown need and saw the Passport, but the script
  did not find an active "Ask this employer" button on that page. Signed out,
  the same page shows "Sign in to ask". The ask action needs a manual check
  as a signed-in candidate.
- The accessibility screenshot and flow checks ran on the dev server. I did not
  run a separate production preview pass.
- The older guide tour still uses its own card styles; only the new help panel,
  welcome flow, jobs page, cards and start-here card use the shared tokens.
- The "Best fit" info button is visible on keyboard focus, not by default (see
  section 7).
