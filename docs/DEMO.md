# Nirbandha demo: the employer-to-candidate loop

One loop, two logins. An employer posts a job and states what is true. A candidate asks
about the rest. The answer updates the Accessibility Passport for everyone, live, with
no page refresh.

This script uses the real app and the real data layer. There is no separate demo mode.

## Before the demo (one time)

Requirements: Node.js 22 or newer. Run everything from the project folder.

```bash
npm ci
npm run reset-demo     # clears test/demo rows and restores the loop seed
npm run dev            # note the address Vite prints, for example http://localhost:8080/
```

`npm run reset-demo` also runs the seed. To seed without clearing other rows, run
`npm run seed:demo`. Both commands are idempotent: they never create duplicates.

On first open of `/jobs`, the app also seeds 20 sample listings. The loop job
"UI/UX Designer" at Pixelmint Design stays the newest copy of that role, so the Jobs list
shows it once with the tag "Posted by the employer".

## Seeded state

| Item              | Value                                                                                                                                                                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Employer account  | `employer@nirbandha.example` / `demo1234` (company: Pixelmint Design, approved)                                                                                                                                                                                         |
| Candidate account | `komal@nirbandha.example` / `demo1234` (name: komal, 5 needs)                                                                                                                                                                                                           |
| Job               | "UI/UX Designer", published, `demo-loop-pixelmint-designer`, 4 of 30 items stated, 26 unknown                                                                                                                                                                           |
| Candidate needs   | Keyboard-friendly application, Captioned meetings, Remote or hybrid work, Flexible hours, Quiet workspace                                                                                                                                                               |
| Open questions    | 1. "Can I complete the application and the portfolio upload using only a keyboard?" (Keyboard-friendly application) 2. "Is the studio hybrid for everyone, or only senior staff?" (Remote or hybrid work) 3. "Do you provide a quiet room for calls?" (Quiet workspace) |

Before any answer, komal's Passport for this job is **3 of 5 confirmed**: Captioned
meetings (Employer statement), Flexible hours (Employer statement) and Remote or hybrid
work (Listing). Keyboard-friendly application and Quiet workspace show Unknown.

## Two-browser setup

Use two separate browser windows, or one normal window and one private/incognito window,
so each has its own session.

- Window A (left): employer. Open `/login`, choose the **Employer portal** tab, sign in
  with `employer@nirbandha.example` / `demo1234`. You land on `/employer` with the
  employer header: Overview, Post a job, My jobs, Questions (3).
- Window B (right): candidate. Open `/login`, choose the **User portal** tab, sign in
  with `komal@nirbandha.example` / `demo1234`. The app loads komal's five saved needs
  from the server profile. Open `/jobs` in this window.

Keep both windows visible side by side. Live updates use polling every 5 seconds while
the tab is visible, plus a refetch when the window regains focus.

## The 6 demo steps

1. **Sign in to both windows.** Employer window A at `/employer`; candidate window B at
   `/jobs` (signed in as komal).
2. **Employer posts a job.** In window A open **Post a job** (`/employer/post`). Step 1
   Role: fill title, description, responsibilities, skills, city, work mode, type,
   experience and salary. Press **Next: Accessibility**. Step 2 Accessibility: set each
   need to Yes / No / Not sure yet, add optional notes, set the contact email. The
   preview card on the right shows the same stated count and Passport states candidates
   get. Press **Review and publish**, then **Publish job**. The job appears in My jobs as
   Published.
3. **Candidate finds the job.** In window B, without refreshing, the new job appears on
   `/jobs` within 5 seconds (or press the window again to refetch on focus). It carries
   the tag **Posted by the employer**. Open it. The header says "Posted by the employer",
   the Passport card on the right is 380px wide on desktop and sticky, and the
   **Questions about this job** section sits under **About the role** with the public
   Q&A thread.
4. **Candidate asks a question.** In window B, press **Ask the employer** in the verdict
   bar, the Passport card, or on the job card. The page scrolls to the composer in
   **Questions about this job** and preselects the unknown need. Keep or change the need
   chip (or choose **Something else**), type up to 500 characters (live counter), press
   **Send question**. The question appears in the thread as "A candidate · just now"
   with **Waiting for the employer**. The candidate's name and needs are never sent to
   the employer.
5. **Employer answers it.** In window A, the **Questions** badge in the header shows the
   new open count within 5 seconds. Open **Questions** (`/employer/questions`). Pick the
   question on the left. On the right read the question, the job, "A candidate", the
   related need and its current state. Type the answer (max 600, counter), choose what it
   means for the Passport: **Met**, **Not met** or **Don't change** (default). If the
   need is Unknown you must choose Met or Not met before publishing. Read the live
   sentence, tick "I confirm this answer is accurate. Nirbandha does not verify it.",
   then press **Publish answer** (use **Save draft** to keep it unpublished).
6. **Passport updates for everyone.** Watch window B without refreshing. Within 5
   seconds the thread shows the employer answer (employer badge, Pixelmint Design,
   today's date, answer text, and the chip "Passport updated: <need> is now Met"). The
   Passport card on the right updates: the need is now **Met**, source **Employer
   answered**, date today, and the confirmed count goes up by 1 (for komal: 3 of 5 to
   4 of 5). A mint label "Updated by an employer answer" shows briefly. Screen readers
   hear "New answer from Pixelmint Design" through an `aria-live="polite"` region.

## Reset before every demo

```bash
npm run reset-demo
```

This deletes loop answers (and their answer-derived statements), restores the 3 open
questions, the 4 stated + 2 not-sure statements, the job's publish state, both demo
accounts and komal's 5 needs. Reload both windows (or wait 5 seconds on a visible tab).

Use **Settings → clear site data** (or a fresh private window) if the candidate browser
kept an old local profile.

## Recovery plan

- **No projected internet:** the whole loop uses the local SQLite database and local
  assets. No internet is needed. If MongoDB Atlas is configured and offline, the app
  falls back to SQLite for reads and writes.
- **Vite port busy:** use the address Vite prints. Both windows must use the same origin
  so cookies work.
- **Seed state was changed during rehearsal:** run `npm run reset-demo`, then open
  `/jobs` once in window B to re-seed the sample listings.
- **Live update looks late:** tabs in the background do not poll. Click the window (focus
  refetch), or wait up to 5 seconds on the visible tab.
- **Questions are rate limited:** 5 questions per candidate per job per day, 20 per day
  total. Use the other demo candidate or reset.
- **A question was reported:** reported questions hide until review. Run
  `npm run reset-demo`.
- **Screen recording backup:** open `/`, record the two windows side by side, and run the
  6 steps above. The recording covers a failure of the live demo.

## What judges should see

No refresh is needed between the two logins. Every change carries who, what and when:
source "Employer statement" or "Employer answered", and a date. Nothing says "verified";
every page says "Nirbandha does not verify employer claims".
