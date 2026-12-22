# Job detail page audit

Target design files: `docs/design/job-detail-desktop.html` was supplied in chat and copied to
`docs/design/`. The PNGs and mobile HTML named in the task were not supplied in this chat, so
`docs/design/` holds only `job-detail-desktop.html`.

## Phase 0 inventory (before redesign)

Screenshots: `docs/audit/job-detail-before/job-detail-{1440,768,390}-{light,dark,hc}.png`
(job `demo-job-meridian-backend`).

| Block on the old page                        | Purpose                                                                                             | Data shown                                                        | Decision                                                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Back link                                    | Navigate to /jobs                                                                                   | none                                                              | Keep (move above header card, 48px target)                                                                             |
| Header card                                  | Title, company, meta, trust badge, Apply now, Save job                                              | title, company, city, mode, type, experience, salary, trust level | Keep and rebuild: add monogram, tags, meta line, fit ring, verdict bar, Listen, Accessible view                        |
| Accessibility Passport card                  | Per-need met/not met/unknown                                                                        | buildPassport entries, source, date, votes                        | Merge into new right-column Passport card; remove how-it-works strip, legend, per-need "Ask this employer" buttons     |
| Accessibility & Inclusion card               | Full access + inclusion list with employer/not-specified labels and legend                          | job.access, job.inclusion, counts                                 | Delete; replaced by one collapsed "Accessibility details" section listing only stated items                            |
| Workplace Compass                            | Workplace items and "Workplace Compatibility 100%"                                                  | access + feedback, `accessibilityFit.score` percent               | Delete (contradictory percentage; duplicates Passport and Accessibility details)                                       |
| "Before you decide" card                     | 2x2 percentage tiles (Career Match %, Workplace Compatibility %, Access source, Missing info count) | match score, fit score, source, gap count                         | Delete (contradictory numbers)                                                                                         |
| Accessibility checklist button + modal       | Checklist modal of listing access items                                                             | audit items                                                       | Delete (duplicate; its content is in Accessibility details and Prepare to apply)                                       |
| Listen to this job block                     | Text-to-speech controls and per-section list                                                        | job speech sections                                               | Keep as one "Listen to this job" action in the header action row; Alt+R stays on the Passport                          |
| "Before you apply" button + dialog           | AI preparation summary and copyable questions                                                       | briefing, AI advice                                               | Delete (replaced by "Prepare to apply"; AI explain control is removed because the old one depends on a server AI call) |
| About the role card + Accessible view toggle | Description, responsibilities, required/preferred skills                                            | about, responsibilities, skills                                   | Keep; "Accessible view" moves to the header action row; hide empty sub-headings                                        |
| Why this match (collapsed)                   | MatchScoreCard, WhyThisJob, ConfidenceCheck ("Your Application Readiness")                          | match percentages, reasons, readiness %                           | Merge into "Prepare to apply" (skills match + gaps + checklist); delete percentage cards                               |
| More (collapsed)                             | CommuteAccessibilityCard, EmployerInclusionCard, Job summary                                        | commute scores, employer listings, facts                          | Delete; move trust and facts into Passport card and meta line                                                          |
| Match explainer modal                        | AI match Q&A                                                                                        | AI answer                                                         | Delete (AI explain control requires the server AI call; not reused)                                                    |
| Employer accessibility audit modal           | Checklist modal                                                                                     | audit items                                                       | Delete (was opened only from the checklist button)                                                                     |
| No footer on route                           | none                                                                                                | none                                                              | Add a simple footer under the page (design)                                                                            |

## Number sources (Phase 1)

All counts on the new page come from `buildPassport` through `src/lib/job-detail-view.ts`:
`verdictInfo`, `passportCountsLine`, `accessDetailGroups`, `prepareApplyInfo`, `skillsMatchInfo`.
The old "Workplace Compatibility 100%" figure, "Before you decide" tiles, Workplace Compass and
ConfidenceCheck are removed from the job detail page.

## Work-mode data bug (Phase 1)

`buildPassport` now treats the need `remote_work` ("Remote or hybrid work") as Met with source
`listing` ("Listing") and the posting date when the listing work mode is Hybrid or Remote.
On-site and missing work mode keep the old behaviour (listing/answer/unknown).

## After screenshots and checks

Screenshots: `docs/audit/job-detail-after/job-detail-{1440,768,390}-{light,dark,hc}.png`.
Audit script: `scripts/audit-job-detail.mjs` (`--verify`, `--capture <dir>`). Results:
`docs/jobs/job-detail-results.json`.

- Checks: 73/73 passed at the time of the last run (axe 0 in light, dark and contrast at
  1440/768/390; contrast 0 failures in all three themes; targets >= 46px with 48px design size;
  no overflow at 390; no nested scrollers; expanded sections on load = 1 (About); no empty
  headings; no duplicate labels in Accessibility details; ring 3/5, verdict copy and Passport
  counts agree; header radius 36px; ring 104px desktop / 76px mobile; right column 380px, sticky
  top 24px; ask buttons open the same dialog; CLS 0.0145; reduced motion 0 animations).
- Unit tests: `tests/job-detail-view.test.ts` (verdict copy fixtures, work-mode bug for Hybrid,
  Remote, On-site and missing mode, one count source, no compatibility percentage).

## Deviations

1. Only `job-detail-desktop.html` was supplied. The two PNGs, the mobile HTML and the jobs design
   files named in the task were not in the chat, so mobile layout follows the written layout D.
2. The site header is sticky (64px). The right column uses the design's 24px sticky offset, so the
   top of the card can sit under the header when the page is scrolled. The Jobs filter rail uses
   96px for this reason.
3. Site footer already exists in the root layout, so the design footer is not repeated on this
   page.
4. Empty Responsibilities / Preferred skills are hidden as required. The demo seed and employer
   job input have no fields for them, so the data layer was not changed to invent content.
5. The optional free-text question is stored on the request (`question` column / Mongo field) and
   shown with the grouped question for employers; it is not added to the answer text.
6. AI explain / Match explainer and the employer accessibility audit modal were removed from this
   page. The old route was their only caller.
7. Phases 2-5 share one page rewrite; commits are grouped as noted in the final report.
