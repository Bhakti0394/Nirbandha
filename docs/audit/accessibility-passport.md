# Accessibility Passport audit

Branch: `audit-passport`. Scope: the Accessibility Passport only. No change to the match algorithm, gestures, eye tracking, or brand.

## 1. Feature map and data flow

Places the Passport appears:

| Surface                        | File                                                   | What it shows                                                                    |
| ------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Job page Passport card         | `src/components/accessibility-passport.tsx`            | Summary line, rows, source and date, Ask employer, Confirm/Dispute, needs picker |
| Job page access details        | `src/components/transparency.tsx`                      | Employer-provided list for all features (no status per candidate)                |
| Structured job view            | `src/components/accessible-job-view.tsx`               | Passport rows inside the Accessibility block                                     |
| Job list card                  | `src/components/job-card.tsx`                          | Shared `AccessStrip` summary                                                     |
| Dashboard "Roles that fit you" | `src/routes/dashboard.tsx` (`RoleFitCard`)             | Shared `AccessStrip` summary and bar                                             |
| Job list sorting               | `src/routes/jobs.index.tsx`                            | Sorts by `accessibilityFit`, which now reads `buildPassport`                     |
| Employer form                  | `src/routes/employer.tsx`                              | Picks `ACCESS_FEATURES` labels, stored as `employer-provided`                    |
| Employer answers inbox         | `src/components/employer-access-dashboard.tsx`         | Answers candidate questions with met/not met + source                            |
| Server logic                   | `src/lib/passport.server.ts`, `src/lib/jobs.server.ts` | Stores answers and votes, decorates public listings                              |

Data flow, per need:

1. Employer marks a feature on the job form. It is stored as `accessibilityFeatures[{key,status:"employer-provided"}]`. Public jobs show it as an `employer_claim`. Date = job `createdAt` (`postedAt`).
2. Candidate asks about an unknown need. `requestAccessNeedHandler` stores one request per candidate and need. It is rejected for static demo listings.
3. Employer answers in the employer portal. `answerAccessNeedHandler` stores `status` (`met`/`not_met`), free-text `source`, and `answeredAt`. It shows as an `employer_statement` with that source and date.
4. A candidate who applied can confirm or dispute an answer. One vote each. If confirmations > 0 and disputes do not outnumber them, the source becomes `candidate_confirmed`. If disputes outnumber confirmations, the need is not counted as met or not met; it is shown as unknown with a "Disputed by applied candidates" marker.
5. Anything not listed or answered is `unknown`, source `not_stated`.
6. `buildPassport(needs, job, now)` in `src/lib/passport.ts` is the only place that decides met / not met / unknown. `accessibilityFit` in `src/lib/accessibility.ts` now reads its result, so the list strip, dashboard and job page cannot disagree.

Rules decided and tested:

- **Unknown never counts as met or not met.**
- **Stale:** a statement older than 365 days is shown as stale (source stays visible with its date) and is not counted as met. It becomes a gap a candidate can ask about.
- **Disputed:** disputes outnumbering confirmations removes the "met" count, and the row says why.
- **Does not apply:** for a Remote role, physical workplace needs (`step_free_access`, `accessible_washrooms`, `accessible_transport`, `accessible_workplace`) keep their status and carry a note that workplace access may not apply. Their status is not changed.
- **No info:** a job with no listed features and no answers shows "No accessibility information yet" and the unknown rows offer Ask the employer.
- **Date honesty:** static demo listings have no posted date, so their rows say "Date not recorded" rather than inventing one.
- **Never "verified":** source words are Employer claim, Employer statement, Candidate confirmed, Page check, Not stated. A page check never sets a need to met.

Word duplicates found and removed:

- `AccessibilityFitCard` repeated the Passport on the job page with a different percentage and wording. Removed; `AccessibilityFit` percentages remain only in the match explainer and application payload.
- The job card, dashboard card and Passport each had their own summary wording and their own met/not-met colours. All now use `buildPassport.summary` and `STATUS_VIEW`.
- The employer inbox showed raw keys (`step_free_access`) and "provided / not provided". It now shows `ACCESS_FEATURES` labels and the candidate words Met / Not met.
- `normalisePrefs` lived in `accessibility.ts` and was imported by `passport.ts`. Moved to `src/lib/prefs.ts` so `accessibility.ts` can read `buildPassport` without a circular import.

Bugs found:

- Employer listing claims used the relative `posted` string ("Today", "3 days ago") as a date, so the card could show "Invalid Date". Employer jobs now carry `postedAt` (ISO) and dates are formatted as "4 December 2026".
- `pendingQuestions` was `requests - answers.length`, which counted already-answered needs when several candidates asked the same thing. It now counts only requests whose need has no answer.
- Public listings had per-job vote totals but not per-answer counts, so the list and the Passport card could disagree on a contested answer. `decoratePublicJobs` now attaches `confirms` / `disputes` to each answer.
- The outer section on the job page and the card shared `aria-labelledby="passport-heading"`, which made two landmarks with the same name. Fixed.
- Low-contrast text on the job page: `--muted-foreground` was 4.48:1 on cream, brand-coloured text links were 1.64:1, the `Alt R` key hint was 4.08:1, and the trust badge text was 3.44:1. All fixed.

## 2. Issues found

| #   | Severity | Issue                                                                                                                                  | Status            | File                                                                                                                        |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1   | High     | Passport status decided twice (card vs fit helpers), wording and colours drifted                                                       | Fixed             | `src/lib/passport.ts`, `src/lib/accessibility.ts`                                                                           |
| 2   | High     | Employer listing claims could show "Invalid Date"                                                                                      | Fixed             | `src/lib/jobs-data.ts`, `src/lib/passport.ts`                                                                               |
| 3   | High     | Pending question count included answered needs                                                                                         | Fixed             | `src/lib/passport.server.ts`                                                                                                |
| 4   | High     | Rows were static list items, not buttons; no 44px target, no details panel                                                             | Fixed             | `src/components/accessibility-passport.tsx`                                                                                 |
| 5   | High     | Row accessible name was not a sentence and did not contain visible text (axe)                                                          | Fixed             | `src/components/accessibility-passport.tsx`                                                                                 |
| 6   | High     | Duplicate landmark name on job page (axe)                                                                                              | Fixed             | `src/routes/jobs.$jobId.tsx`                                                                                                |
| 7   | High     | Contrast failures on job page (axe, 4 node groups)                                                                                     | Fixed             | `src/styles.css`, `src/components/job-trust.tsx`, `src/components/accessibility-passport.tsx`, `src/routes/jobs.$jobId.tsx` |
| 8   | High     | No stale rule, dispute rule, not-applicable note or no-info state                                                                      | Fixed             | `src/lib/passport.ts`                                                                                                       |
| 9   | Medium   | Summary word order and wording differed per surface; unknown not explained in numbers                                                  | Fixed             | `src/components/access-strip.tsx`                                                                                           |
| 10  | Medium   | Duplicate `AccessibilityFitCard` on job page                                                                                           | Removed           | `src/components/transparency.tsx`                                                                                           |
| 11  | Medium   | No loading skeleton, no error state, no legend                                                                                         | Fixed             | `src/components/accessibility-passport.tsx`                                                                                 |
| 12  | Medium   | List had no per-answer vote counts                                                                                                     | Fixed             | `src/lib/jobs.server.ts`                                                                                                    |
| 13  | Medium   | Employer inbox showed raw keys and "provided" wording                                                                                  | Fixed             | `src/components/employer-access-dashboard.tsx`                                                                              |
| 14  | Low      | `Ally` button aria-label did not contain visible text (axe)                                                                            | Fixed             | `src/components/accessibility-toolbar.tsx`                                                                                  |
| 15  | Low      | `src/components/transparency.tsx` had unused imports after removing the fit card                                                       | Fixed             | `src/components/transparency.tsx`                                                                                           |
| 16  | Info     | Static demo listings have no real date; shown as "Date not recorded"                                                                   | Open by design    | `src/lib/passport.ts`                                                                                                       |
| 17  | Info     | Full `eslint .` reports Prettier CRLF errors on 52 files from the Windows checkout (no logic errors). Changed files lint with 0 errors | Open, environment | repo-wide                                                                                                                   |

## 3. Browser walkthrough (Playwright, Chrome, demo data)

Scripts:

- `node scripts/audit-passport.mjs --label after --axe` captures the job page `demo-job-kaveri-analyst` with five needs (`screen_reader`, `captioned_meetings`, `step_free_access`, `accessible_washrooms`, `assistive_tech`) at 1440, 768 and 390 px in light, dark and high-contrast, plus expanded and keyboard-focus states, and runs axe at the three widths.
- `--label before` was run with the previous code (stashed, then restored) for the before screenshots.
- `node scripts/audit-passport-checks.mjs` reads the DOM at 390 px.

What the checks returned after the change:

- Summary: `1 of 5 confirmed · 1 not met · 3 unknown`. Primary action: `Ask the employer`.
- Row order: not met, unknown, unknown, unknown, met.
- Row button heights at 390 px: 86, 84, 58, 84, 72 px (all ≥ 44).
- Row accessible names, for example: `Captioned meetings : Not met . Employer statement (Client calls run on a platform without live captions; transcripts follow later (checked with the hiring team)), 5 December 2026 Show details`, and `Screen-reader friendly : Met . Employer claim (Listed by the employer), 4 December 2026 Show details`.
- Tab from the first row goes to the second row; the focused row has a 2px ring (`rgb(25, 23, 22) 0px 0px 0px 2px`).
- Horizontal overflow at 390 px: 0 px.
- axe (WCAG 2.x rules): 0 violations at 1440, 768 and 390 px in light mode. Raw output: `docs/audit/axe-results.json`.

Not done in the browser (state this as a gap):

- Signed-in candidate flow (ask → answer → confirm/dispute) and the employer answer flow were not clicked through in Playwright. The seeded demo candidate has an unusable password by design. These paths are covered by `tests/passport.test.ts` server tests, and the earlier session-cookie bug was fixed in this branch's base.
- The before/after images were captured, but the image viewer was not available in this run, so no visual judgement was made from the pixels. Layout facts above come from DOM measurements.

### Before and after screenshots

All files are in `docs/audit/screenshots/`.

| Width | Mode          | Before                      | After                      |
| ----- | ------------- | --------------------------- | -------------------------- |
| 1440  | light         | `before-job-1440-light.png` | `after-job-1440-light.png` |
| 1440  | dark          | `before-job-1440-dark.png`  | `after-job-1440-dark.png`  |
| 1440  | high contrast | `before-job-1440-hc.png`    | `after-job-1440-hc.png`    |
| 768   | light         | `before-job-768-light.png`  | `after-job-768-light.png`  |
| 768   | dark          | `before-job-768-dark.png`   | `after-job-768-dark.png`   |
| 768   | high contrast | `before-job-768-hc.png`     | `after-job-768-hc.png`     |
| 390   | light         | `before-job-390-light.png`  | `after-job-390-light.png`  |
| 390   | dark          | `before-job-390-dark.png`   | `after-job-390-dark.png`   |
| 390   | high contrast | `before-job-390-hc.png`     | `after-job-390-hc.png`     |

Extra after captures: `after-job-1440-expanded.png` (first unknown row opened), `after-job-1440-focus.png` (keyboard focus ring on a row).

## 4. Rubric scores

Scores are 1 to 5. "Before" is judged from the previous card code and the axe report on the old page. "After" is judged from the code and the DOM checks above; visual review by a person is still recommended.

| Area          | Before | After | Evidence                                                                                                                                                                                                                                                                                |
| ------------- | ------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workflow      | 3      | 4     | Before: Ask was hidden inside rows and the summary did not say what to do. After: one primary action (`Ask the employer` when any need is unknown, `Apply with your needs` on a full fit), rows sorted so gaps come first. Not 5 until the signed-in click-through is run in a browser. |
| Clarity       | 2      | 4     | Before: each surface had its own words ("answered needs met", "X met · Y unknown", "Access Fit %"). After: one summary line `1 of 5 confirmed · 1 not met · 3 unknown` and one status legend in one tap.                                                                                |
| Effort        | 3      | 4     | Before: 5 rows of dense text with two controls. After: rows are buttons with a one-line source and date, a details panel, 44px+ targets, and an explanation of each status and source in one tap.                                                                                       |
| Edge states   | 2      | 4     | Before: no stale, dispute, not-applicable, loading or error rule. After: all are built and tested; no-info banner added. Static demo rows have no real date ("Date not recorded").                                                                                                      |
| Accessibility | 2      | 4     | Before: 3 axe violation groups including label/name mismatch on rows and duplicate landmark; contrast 1.64:1 on brand links. After: axe 0 at 1440/768/390, row focus ring verified, rows read as sentences. Not 5 until a screen-reader user checks it.                                 |
| Mobile        | 3      | 4     | Before: no overflow but rows were not tappable as controls. After: 390 px has 0 px overflow, row buttons are 58 to 86 px tall, screenshots taken at 390 in three modes.                                                                                                                 |
| Honesty       | 4      | 5     | "Verified" is never claimed; sources are limited to five fixed words with one-line meanings; stale statements and disputed answers are excluded from "confirmed"; demo listings say illustrative; missing dates say so.                                                                 |

## 5. Tests added

- `tests/passport.test.ts` (26 tests, 12 of them new):
  - summary wording and exact counts;
  - every entry has a fixed source word, a matching label and a date label;
  - unknown never counted as met or not met;
  - no needs set;
  - no-information job;
  - employer entered nothing but a listing exists;
  - disputed answer is not counted as met; confirmed answer uses "Candidate confirmed";
  - stale statement older than a year becomes unknown and is flagged; boundary at 365 days;
  - need that may not apply to a remote role keeps its status with a note;
  - sort order not met → unknown → met;
  - fit helpers and Passport agree on counts and summary;
  - server: pending count ignores answered needs; detail answers and public listing answers carry the same facts.
- `tests/passport-ui.test.tsx` (new, 4 tests): status chip shows word and icon for met, not met and unknown; summary line renders all three statuses; empty state; same output for the same job and needs.

Command results after the final edit:

- `npx tsc --noEmit`: exit 0.
- `npx eslint` on all changed files: 0 errors, 1 warning (react-refresh on an existing export). Full `eslint .` fails only on Prettier CRLF errors in 52 files from the Windows checkout.
- `npx vitest run`: 26 files, 353 tests passed.
- `npx vite build`: exit 0 (client, SSR and Nitro built).
- `node scripts/audit-passport.mjs --label after --axe`: axe 0 violations at 1440, 768 and 390.

## 6. What only a human can verify

1. Read the after screenshots and confirm the five-second test: summary line and status should be the first things seen.
2. Use a real screen reader (NVDA, VoiceOver or TalkBack) on the job page: row sentence, legend, expanded panel, toggles.
3. Check dark mode and high-contrast mode by eye; axe ran in light mode only.
4. Check 200% browser zoom and the in-app large text setting.
5. Click through the signed-in candidate flow (ask, refresh, confirm/dispute) and the employer answer flow in the running app.
6. Confirm that someone who reads only the summary line understands that "confirmed" is an employer statement, not a check by Nirbandha.
