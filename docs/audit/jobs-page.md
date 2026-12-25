# Jobs page redesign (`/jobs`)

Branch: `redesign-jobs`. Date: 19 December 2026.

Goal: a first-time disabled user understands the page in five seconds, finds a
job in three steps, and a judge sees a clean page. Everything works with a
keyboard, screen reader, voice, hand control and eye control.

## Screenshots

All screenshots are in [`docs/jobs/screenshots`](../jobs/screenshots).

| View               | Before                       | After                       |
| ------------------ | ---------------------------- | --------------------------- |
| 1440 light         | `before-jobs-1440-light.png` | `after-jobs-1440-light.png` |
| 1440 dark          | `before-jobs-1440-dark.png`  | `after-jobs-1440-dark.png`  |
| 1440 high contrast | `before-jobs-1440-hc.png`    | `after-jobs-1440-hc.png`    |
| 768 light          | `before-jobs-768-light.png`  | `after-jobs-768-light.png`  |
| 768 dark           | `before-jobs-768-dark.png`   | `after-jobs-768-dark.png`   |
| 768 high contrast  | `before-jobs-768-hc.png`     | `after-jobs-768-hc.png`     |
| 390 light          | `before-jobs-390-light.png`  | `after-jobs-390-light.png`  |
| 390 dark           | `before-jobs-390-dark.png`   | `after-jobs-390-dark.png`   |
| 390 high contrast  | `before-jobs-390-hc.png`     | `after-jobs-390-hc.png`     |

Before captures show the old page with needs set in three places, the long
sidebar, and the polluted list. After captures show the new page with two
saved needs. The mobile bottom sheet is `after-jobs-390-filters-sheet.png`.

Task screenshots from `scripts/audit-jobs.mjs`:

- `task-0-needs-saved.png` — two needs saved through the shared editor.
- `task-a-1-remote-jobs.png` — Remote work mode chosen, best-fit list.
- `task-a-2-job-detail.png` — the first remote job opened.
- `task-b-hybrid-bengaluru.png` — Hybrid + Bengaluru filter applied.
- `task-c-cleared.png` — after one click on Clear all.
- `task-d-need-changed.png` — first result after one need changed.

## Issues found and what changed

| #   | Issue on the old page                                                                                                   | Change                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Access needs could be set in three places with three wordings.                                                          | One line, "Matching your needs", backed by the saved profile needs. "Edit" opens the same needs dialog used on the dashboard. Removed "Support I'd like at work" and the sidebar "Accessibility support" list.                                            |
| 2   | Long sidebar with nested scrolling lists (City, Accessibility support). Multi-choice filters looked like radio buttons. | Sidebar removed. Work mode is a visible chip group, job type is a dropdown, the rest is in a "More filters" side sheet (bottom sheet at 390px). Groups are fieldsets with legends, checkboxes with counts, Apply and Clear. No nested scroll in the page. |
| 3   | 166+ near-identical listings and a confusing "View demo listings instead of employer postings" checkbox.                | Polluted test rows removed. Seeding uses stable IDs and is idempotent. One list of 20 varied sample listings, each tagged "Sample". The checkbox is gone; "Hide sample listings" is an option in More filters and shows as an active chip when on.        |
| 4   | Tiny grey helper text with jargon ("unspecified", "web search").                                                        | All helper text is at least 14px with 4.5:1 contrast. Plain words. One helper line under the title.                                                                                                                                                       |
| 5   | Sparse job cards: no fit reason, no posted date, no save button.                                                        | Card rebuilt: title, Sample tag, company, city, work mode, posted date, shared AccessStrip, trust label, one fit-reason line, Save button, View job button. 10 cards per page, then Load more.                                                            |
| 6   | Copy contradicted itself about access needs and sorting.                                                                | One rule is stated in the UI and used everywhere (see below). Fairness copy fixed across the app.                                                                                                                                                         |
| 7   | Results were not counted or announced, and filters kept no focus.                                                       | Result count is in an `aria-live` region. Filter controls stay mounted, so focus stays where it was.                                                                                                                                                      |
| 8   | Zero results was a blank page.                                                                                          | Zero results shows "Remove …" buttons for each active filter and "Show all jobs".                                                                                                                                                                         |
| 9   | Web search privacy was undefined.                                                                                       | New opt-in checkbox: "Also search the web: sends your search words only". Only the search words are in the request body. Web results carry the label "From the web: no access information".                                                               |
| 10  | No loading, error, offline or voice-not-supported states.                                                               | Loading skeletons, error with Retry, offline banner, and a visible voice-not-supported note with a spoken state.                                                                                                                                          |
| 11  | Touch targets and spacing broke dwell and eye control.                                                                  | Every clickable target in the page is at least 48px tall with at least 8px between targets. Measured: 0 small targets, 0 nested scrollers, 0 text under 14px.                                                                                             |
| 12  | Active nav link failed contrast in the header.                                                                          | Fixed the active link class so axe reports 0 violations in all themes.                                                                                                                                                                                    |

## Data changes and why

Cause of the 166+ listings: the test suite wrote to the dev database
(`data/ableo-auth.sqlite`). Every `npm test` run created test employers on test
email domains and published jobs into the same file. Before the reset the file
held 260 jobs: 251 from test runs and 9 sample listings. 128 applications and
32 feedback rows also came from tests.

Changes:

- `tests/setup.ts` and `vitest.config.ts`: every test file now gets its own
  throw-away SQLite file in the system temp folder, set through
  `ABLEO_AUTH_DB`. Tests no longer touch `data/ableo-auth.sqlite`.
- `npm run reset-demo` (`scripts/reset-demo.mjs`): deletes test-domain rows and
  all demo rows, then keeps real rows (one real draft job was kept). It removed
  259 jobs, 500 test users, 128 applications and 32 feedback rows.
- `src/lib/demo-seed.server.ts`: 20 varied sample listings with stable IDs
  (`demo-job-<key>`). Roles, companies, cities, work modes and salary types
  vary. Some needs are met, some not met (employer answers), some unknown, and
  two listings have no access information at all. Inserts use
  `ON CONFLICT(id) DO NOTHING`; Mongo uses upserts. Seeding twice gives the same
  20 rows (covered by a test).
- Demo jobs get `sample: true` in `employerJobToJob`. `jobListingSource` returns
  "Sample listing". Cards show a "Sample" tag.
- Counts after reset: 20 published sample listings (8 Remote, 8 Hybrid, 4
  On-site).

## Sort rule (plain words)

The rule is shown on the page and implemented once in `sortJobs()`
(`src/lib/search.ts`):

> Best fit shows the fewest needs not met first, then the most needs confirmed,
> then the newest job. Unknown needs never count against a job, and those jobs
> are never hidden.

- Fewest `not_met` needs first.
- Then most `met` (confirmed) needs.
- Then newest `postedAt`.
- Unknown needs never change the order against a job.
- Jobs without access information stay in the list.
- "Newest" is the second sort option. With no saved needs, the list is sorted
  by newest.

Duplicate listings (same title, company, city and work mode) are removed by
`dedupeJobs()`, keeping the newest copy. Access needs never filter jobs out.

## Wording merges

One shared list of need names (`ACCESS_FEATURES` and `ACCESS_CATEGORIES` in
`src/lib/jobs-data.ts`) now drives the needs dialog, the "Matching your needs"
line, filters and cards. Old saved choices are mapped in
`src/lib/prefs.ts` (`NEED_MERGES`, `normalisePrefs`). Old answer keys are still
matched through `needAliases`.

| Old wording(s)                                     | New shared wording                        |
| -------------------------------------------------- | ----------------------------------------- |
| Captions-first meetings, Captioned meetings        | Captioned meetings                        |
| Chat-based interviews, Text-based communication    | Text-based communication                  |
| Flexible work, Flexible hours                      | Flexible hours                            |
| Remote days, Remote or hybrid options, Remote work | Remote or hybrid work                     |
| Accessible website/application                     | Accessible website and forms              |
| Assistive technology support                       | Help to use your own devices and software |
| Sign-language interpreter / video interview        | Sign-language interpreter                 |
| Clear interview formats shared in advance          | Interview format shared in advance        |
| Extended time for assessments                      | Extra time for tests                      |
| Leave flexibility                                  | Flexible leave                            |
| Accessible parking / transport nearby              | Accessible parking or transport nearby    |

Removed surfaces: "Support I'd like at work" panel, sidebar "Accessibility
support" filter group, duplicate "Your access needs" compact line on `/jobs`,
"View demo listings instead of employer postings" checkbox.

Fairness wording now used everywhere:

> The skills match score never uses disability. Access needs are used only to
> show you how well each job supports you. They are not shared with employers
> unless you agree when you apply.

Updated in: `src/routes/dashboard.tsx` (proof card and needs editor),
`src/components/match-insights.tsx`, `src/components/workplace-compass.tsx`,
`src/components/confidence-check.tsx`, `src/components/application-wizard.tsx`,
`src/components/needs-picker.tsx`, `src/lib/privacy.ts`,
`src/lib/accessibility.ts`.

## Web search privacy

- `src/lib/web-search.ts`: `buildWebSearchRequest(searchWords)` is the only
  place that builds the request. It accepts search words only and returns
  `{ query, limit }`.
- `src/lib/web-search.server.ts` sends that body to the web search service. If
  `TINYFISH_API_KEY` is not set, it returns a plain notice; job search still
  works. No live service call is made in tests.
- `src/lib/web-search.functions.ts` validates only `{ q: string }`.
- The checkbox appears only when the user has typed a search. Results are
  labelled "From the web: no access information" and never show access facts.
- `tests/jobs-page.test.ts` proves the request has only `query` and `limit` and
  no need keys or labels.

Note: the app had no working live web search call before this change. The old
code only had static rows marked "Discovered via web search". The new module
adds the minimal opt-in path and the privacy test. The exact TinyFish API shape
could not be checked from this project, so the live call needs a human check
with a real key.

## Checks run

| Check                                                                      | Result                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit`                                                         | exit 0                                                                                                                                                                                                                                                                  |
| `npx vitest run`                                                           | 27 files, 368 tests passed                                                                                                                                                                                                                                              |
| `npx vite build`                                                           | exit 0                                                                                                                                                                                                                                                                  |
| `npx eslint` on changed files                                              | exit 0, 0 errors (5 existing fast-refresh warnings in `app-state.tsx`)                                                                                                                                                                                                  |
| `npm run reset-demo`                                                       | removed 259 test/demo jobs, 500 test users; 20 sample listings seeded on next load                                                                                                                                                                                      |
| `node scripts/audit-jobs.mjs`                                              | see below                                                                                                                                                                                                                                                               |
| axe (light, dark, high contrast × 1440, 768, 390)                          | 0 violations in all 9 runs                                                                                                                                                                                                                                              |
| Nested scrollers on `/jobs`                                                | 0                                                                                                                                                                                                                                                                       |
| Targets under 48px in `main`                                               | 0                                                                                                                                                                                                                                                                       |
| Text under 14px in `main`                                                  | 0                                                                                                                                                                                                                                                                       |
| Controls visible above the fold (1440×900, excluding header/nav and cards) | 10 single controls: search field, mic, Find jobs, Edit needs, 3 work-mode checkboxes, job type, More filters, Sort. Grouped: 6 (search, needs, work mode, job type, filters, sort). This is more than 7: the requested layout itself lists 9 controls in the top block. |
| Demo seeding twice                                                         | 20 rows both times, no duplicates                                                                                                                                                                                                                                       |

New unit tests (`tests/jobs-page.test.ts`, 15 tests): sort rule (not-met, met,
unknown, newest), unknown needs never hide a job, one reason line, filters,
option counts, duplicate removal, need merges and old answer keys, web-search
request contains no needs, seeding twice gives 20 rows with no duplicates, and
a mix of met/not-met/unknown/not-stated needs.

Playwright task results (`scripts/audit-jobs.mjs`, real candidate account
created through `/login?mode=register`):

| Task                              | Result                                                                                                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) Remote job that matches needs | 2 interactions: Remote chip, then View job on the first card. 8 jobs fit. First card is Remote with summary "1 of 2 confirmed · 0 not met · 1 unknown". Opened `/jobs/demo-job-nimbus-support`.      |
| (b) Hybrid in Bengaluru           | 2 filter choices: Hybrid chip, then Bengaluru in More filters and Apply (4 clicks including opening the sheet). 1 job fits; it is Hybrid and Bengaluru.                                              |
| (c) Clear everything              | 1 click on Clear all. 0 active chips, 20 jobs fit.                                                                                                                                                   |
| (d) Change one need               | Replaced Screen-reader friendly with Quiet workspace. First reason line changed from "Confirms screen-reader friendly and captioned meetings." to "Confirms captioned meetings and quiet workspace." |

Raw data: [`docs/jobs/audit-results.json`](../jobs/audit-results.json).

## What only a human can verify

- Microphone: real speech recognition in Chrome/Edge, the "Listening" state,
  the spoken announcement, and the browser-not-supported message on Firefox or
  a browser without Web Speech.
- Screen reader sound: NVDA, JAWS, VoiceOver or TalkBack reading the Search
  landmark, the live result count, the chips, the More filters sheet, and the
  needs dialog in a sensible order.
- Real camera lighting and hand/eye control: dwell and blink click on the new
  48px targets, and the More filters sheet with gaze/hand scroll.
- Real devices: 390px phone layout (bottom sheet feel, on-screen keyboard) and
  768px tablet. Screenshots were viewed only as files, not on a device.
- Live web search with a real `TINYFISH_API_KEY`: confirm the vendor endpoint
  and response shape. The privacy test covers the request body only.
- High contrast and large font settings on a real display.
