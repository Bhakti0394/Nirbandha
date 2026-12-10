<div align="center">

# Ableo

### A job platform built for people with disabilities

**Find a role. State your access needs once. See what a workplace really offers — before you apply.**

</div>

---

## What Ableo is

Ableo is an accessibility-first job platform. A candidate writes their access needs one time in an
**Accessibility Passport**. Ableo then shows, for each role, which of those needs the employer has
answered, which are not met, and which are still unknown. Nothing is guessed and nothing is
presented as confirmed unless the employer said it.

The product is built so that the same task works with a keyboard, a screen reader, the voice
assistant, hand gestures, or eye gaze.

---

## Main features

### 1. Accessibility Passport

The centre of the product. A candidate records the support they need — for example a screen reader,
captions, flexible hours, a step-free workplace, or extra time in an interview.

- The Passport is private by default. The candidate chooses what an employer sees.
- Each job page has a Passport section: needs met, needs not met, and unknown.
- Fit, transparency and workplace compass details sit inside the same section, in one place.
- The candidate can read the Passport aloud with the **Listen** button.

### 2. Honest job listings

- A job card shows the title, company, city, work mode, how many access needs are answered, and one
  small trust label.
- Each job page shows **Before You Apply** and **About the role**, plus two collapsed sections:
  **Why this match** and **More**.
- Ableo does not run its own accessibility audit. A listing is either **employer stated** or
  **demo data**. Demo roles are labelled "Demo" and their access details are marked as not
  confirmed.

### 3. Janvi voice control

Speak a command and Ableo acts on it.

- Wake phrase **"Hey Janvi"**, plus standby, help, and a numbered click-target overlay.
- Commands: open jobs, open job, open first job, open job 2, save job, go back, search, scroll,
  read the page, and the accessibility toggles.
- The browser speech engine often returns near-misses. Ableo asks for five alternatives, tests each
  one, and compares the heard words with known phrases. A close match runs; a weak match asks
  **"Did you mean …?"** first.
- The voice panel has a live transcript toggle, a copyable voice log, and phrase hints.
- **Ableo does not record or store audio. Your browser's speech service may process it.**

### 4. Hands-free input

- **Hand gestures** with the camera (`@mediapipe/tasks-vision`, local WebAssembly): pinch, open
  palm, fist, thumbs up and swipes.
- **Eye gaze** with a calibrated on-screen pointer.
- Both are opt-in and run on this device only. Keyboard and voice equivalents exist for every
  action.

### 5. Ally accessibility settings

One drawer for the display and reading options: high contrast, dark mode, dyslexia-friendly font,
reading ruler, live captions, distraction-free mode, and text size. Assistive profile presets sit at
the top of the drawer.

### 6. Applications, saved jobs and resume help

- A step-by-step application form with a review step, and a "Need a resume? Build an accessible
  one." link inside the form.
- Resume Builder and Resume Match open from the account menu under one **Resume** entry.
- Saved jobs and an application tracker on the dashboard.

### 7. Employer portal

Employers post roles and answer the access needs they support. When an employer answers a need, the
candidate sees that answer on the job page, marked as stated by the employer. Employers cannot open
candidate-only pages.

---

## Pages

| Page | What it is |
| --- | --- |
| `/` | Landing page |
| `/dashboard` | Welcome, access needs card, next step, role cards, recent applications, saved jobs |
| `/jobs` | Job search and filters |
| `/jobs/:jobId` | Job page with the Accessibility Passport |
| `/applications` | Submitted applications |
| `/saved` | Saved jobs |
| `/profile` | Profile and Passport |
| `/resume-builder`, `/resume-match` | Resume tools, linked from the account menu |
| `/employer` | Employer portal |
| `/privacy` | Privacy and India RPwD rights guide |

---

## Tech stack

- React 19, TypeScript, Vite, TanStack Start and Router
- Tailwind CSS 4 and Radix UI
- MongoDB Atlas, with a local SQLite fallback
- Google Gemini for match explanations and accommodation drafts (optional)
- Web Speech API for voice input and read-aloud
- `@mediapipe/tasks-vision` for local hand tracking
- Vitest for tests

---

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

The dev server prints its address. `APP_URL` in `.env` defaults to `http://localhost:8080`.

### Environment variables

| Name | Needed | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | No | Atlas connection string. Empty means local SQLite at `data/ableo.db`. |
| `GEMINI_API_KEY` | No | Match explanations and accommodation drafts. Without it, Ableo uses local rules. |
| `RESEND_API_KEY` | No | Email delivery. Without it, email text is written to the server console. |
| `ADMIN_EMAILS` | No | Comma-separated emails with access to both portals. |
| `REQUIRE_EMAIL_VERIFICATION` | No | `true` blocks sign-in until the email is confirmed. |

Never commit `.env`.

### Scripts

| Command | Use |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Production build |
| `npm run preview` | Preview the build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Vitest |

---

## Demo notes

- Seeded sample jobs are demo data. They are labelled "Demo", and their access details are not
  confirmed.
- Ableo shows what an employer stated. It does not certify a workplace.
- Voice needs a Chromium-based browser (Chrome or Edge) and microphone permission. Hand gestures
  need camera permission. Both are opt-in and can be turned off at any time.

---

## Privacy

- Disability details, pronouns and gender identity are never required to search or apply.
- The candidate decides what the employer sees in an application.
- Camera frames and audio are not sent to a server by Ableo. Hand tracking runs in the browser.
- **Ableo does not record or store audio. Your browser's speech service may process it.**
