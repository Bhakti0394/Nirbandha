<div align="center">

<img src="docs/banner.svg" alt="Nirbandha — Work, without barriers." width="100%" />

# Nirbandha

**Work, without barriers.**

_Know before you apply._

[![CI](https://github.com/Bhakti0394/nirbandha/actions/workflows/ci.yml/badge.svg)](https://github.com/Bhakti0394/nirbandha/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-2f6f5e.svg)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6.svg)
![React](https://img.shields.io/badge/React-19-149eca.svg)
![TanStack Start](https://img.shields.io/badge/TanStack-Start-ff4154.svg)

</div>

Nirbandha (निर्बन्ध) means "unbound, free of restrictions".

**Nirbandha is a job platform for disabled job seekers. It puts accessibility on the job, not on the
person.**

A candidate states their access needs once. After that, every job answers a simple question, before
the candidate applies: _will this workplace work for me?_ Each need is marked **met**, **not met** or
**unknown**, with a source and a date. Unknown needs can be put to the employer as a public
question, and the answer is saved for every candidate who looks at that job.

That is the difference. Most job boards describe the role and the city. Nirbandha also describes the
workplace — and it makes the employer keep a record of what they promised.

What a candidate sees on one page:

- A clear Passport: what is met, what is not met, and what nobody has answered.
- Who said it, and when. No silent claims.
- A trust level that grows from evidence, not from a label.
- A way to ask about a gap and get a public answer.
- A way to apply with the accommodation they need, shared only if they choose.
- Hands-free control: use the whole site with a hand, your eyes or your voice.

### Hands-free, without a mouse

This is the part that stands out. A candidate can browse, read a Passport, ask an employer and
apply without touching a mouse or a keyboard.

| Mode          | How you use it                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------- |
| **Hand mode** | Raise one index finger to point. Hold still to click. Two fingers up to scroll. A fist pauses.    |
| **Eye mode**  | Look at a control and hold your gaze to click. A short calibration fits the pointer to your eyes. |
| **Voice**     | Say "Hey Janvi", then a command such as "open jobs", "click Save" or "read passport".             |

Only one mode runs at a time, so a stray hand never fights a stray look. `Alt + H` opens the
menu, and every action has a keyboard shortcut. The camera and microphone stay on your device:
hand and eye tracking run in the browser, and no video is uploaded.

Every mode has limits. Light, camera height and distance change the result. The **Hands-free limits**
section names them all, so you can judge the feature before you trust it.

## The problem

A disabled job seeker usually learns what a workplace is really like after the interview, or after
the first week. Job boards list a role and a location. They do not say whether the assessment works
with a screen reader, whether meetings are captioned, or whether the building is step-free. The
candidate has to apply blind, then ask, then hope.

The scale of the gap is large. The Tribune reported in February 2022 that India has about
21 million persons with disabilities, and that about 70% of them are unemployed or underemployed
([The Tribune, 4 February 2022](https://www.tribuneindia.com/news/jobscareers/indias-first-ai-based-job-platform-for-persons-with-disabilities-366971/)).
The same article describes an IIT Hyderabad platform that suggests training and jobs for disabled
candidates. Training helps a candidate get ready. It does not tell them what a specific employer
will provide on the first day.

## What makes Nirbandha different

Some platforms make the website accessible. Some match a candidate to a disability category.
Nirbandha does a different job: it makes the **job** transparent.

| Typical job board                          | Nirbandha                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Accommodations are unknown until you ask   | Accessibility Passport lists each need as **met**, **not met** or **unknown**, with a source and a date             |
| Employer claims are unchecked              | Trust level is earned from evidence: employer claim, employer statement, candidate confirmations, basic page checks |
| An answer to one candidate stays private   | An employer answer is saved and shown to every candidate who looks at that job                                      |
| You apply, then find out                   | You read the Passport first, then apply with the accommodations you need                                            |
| Disability data can leak into ranking      | The match score never uses disability, and access needs are shared only with your consent                           |
| A mouse and a keyboard are the only way in | Hand, eye and voice control built in, with a spoken status line and shortcuts for every action                      |

## Feature highlights

| Feature                                              | What it does                                                                                                                                          |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hands-free control**                               | Hand gestures, eye gaze or voice — one input at a time, with no mouse needed.                                                                         |
| **Accessibility Passport**                           | Your stated needs checked against one job: met, not met, unknown, with source and date.                                                               |
| **Ask the employer**                                 | Ask about an unknown need. The answer is saved with its date and shared with everyone.                                                                |
| **Trust levels with candidate confirmations**        | Candidates who applied can confirm or dispute an employer answer.                                                                                     |
| **Before You Apply**                                 | A short briefing and a suggested question, built from real listing data only.                                                                         |
| **Apply with an accommodation request**              | Choose the support you need per application and decide what the employer sees.                                                                        |
| **Search with accessibility filters and read-aloud** | Filter by need, work mode and city; listen to any job page.                                                                                           |
| **Adaptive accessibility settings**                  | Text size, spacing, contrast, dyslexia font, distraction-free mode, reading ruler, captions.                                                          |
| **Guided tour**                                      | A first-visit walk-through, a tour button in the header, and a help prompt when the page sits idle.                                                   |
| **Resume builder and resume match**                  | Build an accessible resume, or import one and see skill coverage per job.                                                                             |
| **Employer portal with company approval**            | Employers state accommodations honestly, answer questions and review applicants.                                                                      |
| **Employer post a job**                              | 3 steps (Role, Accessibility, Review), Yes / No / Not sure with notes, draft autosave, live candidate preview, My jobs, "Posted by the employer" tag. |
| **Public candidate Q&A**                             | Anonymous public questions under each job, answered by the employer, visible to every candidate.                                                      |
| **Employer questions inbox**                         | Counters, filters, job selector, draft answers, Passport outcome choice, confirmation and one-step publish.                                           |
| **Live updates without a refresh**                   | New jobs, questions, answers and Passport changes arrive by visible-tab polling every 5 seconds plus focus refetch, with aria-live announcements.     |

## How it works

```mermaid
flowchart LR
  C[Candidate] -->|states access needs once| P[Accessibility Passport]
  J[Job listing] -->|employer states support| P
  P -->|met / not met / unknown + source + date| C
  C -->|asks about an unknown need| E[Employer answer]
  E -->|saved with date, shown to all| P
  C -->|applies, then confirms or disputes| T[Trust level]
  E --> T
  T -->|badge with evidence| J
```

## How to run it

### Prerequisites

- **Node.js 22.x** (the CI workflow uses Node 22).
- **npm** (the repository has a `package-lock.json`; CI runs `npm ci`).
- A modern **Chrome or Edge** if you want to try Hand mode, Eye mode or voice. Camera and microphone
  access need `localhost` or HTTPS.
- No external account and no API key are needed to start.

### Steps

```bash
git clone https://github.com/Bhakti0394/nirbandha.git
cd nirbandha
npm ci
npm run dev
```

Vite prints the address, for example:

```
  ➜  Local:   http://localhost:8080/
```

Open that address. If port 8080 is already in use, Vite picks the next free port and prints it, for
example `http://localhost:8082/`. Use the address that Vite prints.

The first run creates a local SQLite database in `data/` and adds demo employer listings. No `.env`
file is required. Copy `.env.example` to `.env` only when you want to change something.

For the two-browser employer-to-candidate demo, run `npm run seed:demo` (or `npm run reset-demo`)
and follow [docs/DEMO.md](docs/DEMO.md). Demo accounts: `employer@nirbandha.example` and
`komal@nirbandha.example`, password `demo1234`. Both seed commands use MongoDB when `MONGODB_URI`
is set, and SQLite otherwise.

To deploy, read [docs/DEPLOY.md](docs/DEPLOY.md).

### Environment variables

| Key                          | Needed | What it unlocks                                                                                           | Without it                                                                                  |
| ---------------------------- | ------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                | No     | Stores users, jobs and Passport answers in MongoDB Atlas.                                                 | The app uses a local SQLite file (`data/ableo-auth.sqlite`).                                |
| `GEMINI_API_KEY`             | No     | Gemini 2.5 Flash writes the match explanation, the Before You Apply briefing and the accommodation draft. | The app uses built-in rules; every feature still works.                                     |
| `RESEND_API_KEY`             | No     | Sends password reset and verification emails through Resend.                                              | Emails are printed to the server console.                                                   |
| `EMAIL_FROM`                 | No     | Sender name and address. Default: `Nirbandha <no-reply@example.com>`.                                     | The example address is used, and Resend rejects it. Set a real sender before you send mail. |
| `APP_URL`                    | No     | Base URL used in email links. Default `http://localhost:8080`.                                            | Default value.                                                                              |
| `ADMIN_EMAILS`               | No     | Comma-separated accounts that get admin access and can approve employers.                                 | Nobody can approve a company, so an employer cannot publish a job.                          |
| `ALLOWED_HOSTS`              | No     | Extra host names the dev server answers to, comma-separated (for example a tunnel host).                  | Only `localhost` and the local IP work.                                                     |
| `ABLEO_SEED_DEMO`            | No     | Set to `false` to stop demo listing seeding.                                                              | Demo employers and demo jobs are seeded on first run.                                       |
| `REQUIRE_EMAIL_VERIFICATION` | No     | `true` requires a 6-digit code before sign-in.                                                            | Verification codes are optional.                                                            |

`ABLEO_SEED_DEMO` and the other `ABLEO_*` names are internal identifiers. The public name is
Nirbandha, but the code keeps the old prefix so existing databases and settings keep working.

### Commands

```bash
npm run dev        # dev server
npm run build      # production build
npm run preview    # serve the production build
npm test           # Vitest, 423 tests in 32 files
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm run format     # prettier --write .
npm run seed:demo  # add or restore the demo loop rows
npm run reset-demo # remove test and demo rows, then seed
npm run test:e2e   # browser end-to-end checks (needs a dev server on E2E_PORT, default 8123)
```

Each e2e script starts its own dev server on `E2E_PORT` (default 8123) with a temporary database,
and needs a local Chrome or Edge. Nothing else must run first.

### Troubleshooting

| Problem                              | What to do                                                                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Port 8080 is in use`                | Vite prints another port. Open the printed address, or stop the other process.                                                                                                    |
| Camera permission denied             | Use the browser's site settings to allow the camera for this address, then reload. The page says "Camera starting or blocked" until it has access.                                |
| Voice does nothing                   | Use Chrome or Edge, open the app on `localhost` or HTTPS, and check the microphone permission. The speech service also needs a supported language; the default is Indian English. |
| Blank page or hydration error        | Run `npm run build` and read the first error. Clear the browser cache for `localhost`, then reload.                                                                               |
| Passport says unknown for every need | That is correct until the employer answers. Unknown is not a "no". Some listings are demo rows with no employer account behind them.                                              |
| Demo data missing                    | Stop the server, delete `data/ableo-auth.sqlite`, then run `npm run dev` again. Demo listings seed on the next start.                                                             |
| Want a clean database                | Stop the server, delete `data/ableo-auth.sqlite`, then run `npm run dev`. This deletes local accounts, applications and listings.                                                 |

### Another device

Camera, microphone and the browser speech service need a secure context. `http://localhost` counts
as secure. A phone that opens `http://<your-computer-ip>:8080` does **not**, so Hand mode, Eye mode
and voice stay blocked there. To test on a phone, put the app behind HTTPS (a tunnel with
`ALLOWED_HOSTS` set to the tunnel host works). Reading, search, the Passport and applications work
on a phone over plain HTTP; the camera modes do not.

## Try the demo

Demo data seeds itself on the first run, unless `ABLEO_SEED_DEMO=false`.

- Nine demo employers with published listings, plus one demo candidate account.
- Demo accounts use the public password `demo1234`. Use your own account for anything that should
  not be public.
- An employer account starts as `pending`. An admin must approve the company before the employer can
  publish a job. Set `ADMIN_EMAILS` to your own email before you register, then open **Employer
  portal**: the admin sees an **Employer approvals** section with **Approve** and **Reject**.

### Three-minute walkthrough

1. Open `/`, then choose **Find Accessible Jobs**.
2. On `/jobs`, type a role or pick an accessibility filter such as "Screen reader friendly".
3. Open a job. Read the **Accessibility Passport**: met, not met and unknown, each with source and
   date.
4. Press **Ask this employer** on an unknown need. Sign in as a candidate first.
5. Sign in as the approved employer, open **Employer portal**, and answer the question under
   **Candidate questions**. Choose **We provide this** or **We do not provide this**, then **Save
   answer**.
6. Return to the job as the candidate. The answer now appears for everyone, with its date and the
   number of candidate confirmations.
7. Choose **Apply now**, add an accommodation request in the **Accessibility & Accommodation** step,
   and submit. The application appears under **Applications**.

## How to use each feature

The full step-by-step version, with the exact labels and limits, is in
[docs/USER-GUIDE.md](docs/USER-GUIDE.md).

### Accessibility Passport

- **What it is:** your needs checked against one job, as met, not met or unknown.
- **Who uses it:** candidates, before they apply.
- **Where:** every job page, first card below the title.
- **What you see:** "N met • N not met • N unknown", a badge per need, and a **Source** line with a
  date when the employer or a candidate provided it.
- **Limits:** it repeats what the employer stated. It is not an audit of the workplace.

### Ask the employer

- **What it is:** one question per unknown need, answered in public.
- **Who uses it:** a signed-in candidate asks; the employer answers in the employer portal.
- **Where:** **Ask this employer** under an unknown need on the job page.
- **What you see:** "Question sent", then the employer's statement with its date.
- **Limits:** one question per need per candidate. Demo listings have no employer behind them.

### Trust levels

| Level | Label                        | What it means                                                                                      |
| ----- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| 0     | No accessibility information | The employer stated nothing for this role.                                                         |
| 1     | Employer claim               | Support is listed by the employer. Not checked by anyone else.                                     |
| 2     | Employer statement           | The employer answered a candidate's question. Still an employer statement.                         |
| 3     | Confirmed by candidates      | Candidates who applied confirmed the process accessibility.                                        |
| 4     | Basic checks passed          | A basic automated check of the application page found no critical HTML failures. Not a full audit. |

### Before You Apply

- **What it is:** a short briefing and a suggested question, built from the listing only.
- **Who uses it:** candidates.
- **Where:** **Before You Apply** on the job page.
- **What you see:** your matched skills, the skills the role asks for, the access details the
  employer did not provide, and one question you can send.
- **Limits:** it never invents an employer claim. Without `GEMINI_API_KEY` it uses fixed rules.

### Applying with an accommodation request

- **What it is:** a five-step application with a support request step.
- **Who uses it:** signed-in candidates.
- **Where:** **Apply now** on the job page.
- **Steps:** Personal Information → Accessibility & Accommodation → Identity & Name Preferences →
  Application Questions → Review & Submit.
- **What you see:** "Application submitted." and the role under **Applications**.
- **Limits:** the employer sees an accommodation request only if you choose to share it.

### Resume builder and resume match

- **What it is:** build or import a resume, then compare it with a job.
- **Who uses it:** candidates.
- **Where:** account menu → **Resume** → **Build a resume** or **Match a resume**.
- **What you see:** a match score with matched and missing skills.
- **Limits:** the score uses skills, experience and preferences. It never uses disability.

### Hands-free control

- **What it is:** one pointing input at a time: Hand, Eye or Voice.
- **Who uses it:** anyone who cannot use a mouse or a keyboard comfortably.
- **Where:** the **Hands-free** button at the bottom of the screen, or `Alt + H`.
- **What you see:** a status line such as "Hand mode is on. Point with one finger."
- **Limits:** webcam based; light, camera position and distance change the result. Not a medical
  device. Only one mode runs at a time.

### Employer portal

- **What it is:** the place to register a company, post a job and answer candidate questions.
- **Who uses it:** employers and admins.
- **Where:** **Post a job** in the header, or the account menu → **Employer Portal**.
- **What you see:** **Post a job**, **Your posted jobs**, **Applicants**, and for admins **Employer
  approvals**.
- **Limits:** a company must be approved before it can publish. A listing states only what the
  employer selected.

## Hands-free limits

- Only one pointing mode runs at a time. Turn Hand mode off before you start Eye mode, and the same
  the other way round.
- Hand and Eye modes use the webcam on this device. The video stays in the browser; nothing is
  uploaded.
- Results depend on light, camera height, distance and background. A dim room or a shaky camera gives
  worse pointing.
- The modes are a convenience for using this website. They are not a medical device, not an assistive
  technology you can rely on for safety, and they are not a substitute for a screen reader.
- This project has no accuracy benchmark. Do not read a number into it.

## Privacy and responsible AI

- **In the browser:** your access needs, visual settings and saved jobs are stored in `localStorage`
  on this device.
- **On the server:** your account, applications, Passport answers and candidate confirmations are
  stored in SQLite or MongoDB.
- **Employers see** your professional profile, your application answers, and an accommodation
  request only if you choose to share it. They never see disability category, gender identity or
  your legal name unless you share it.
- **Camera processing happens on this device.** Hand and eye tracking run in the browser with
  MediaPipe.
- **Voice recognition may use the browser's speech service.** Chrome and Edge send audio to their
  speech service to make a transcript. **Nirbandha does not record or store audio.**
- **AI text** (match explanation, briefing, accommodation draft) is optional and only runs when
  `GEMINI_API_KEY` is set. Prompts carry the role, skills and accessibility details, never your name
  or your disability.
- **Match score:** skills, experience and work preference only. Disability is never an input.

## Accessibility

Designed with WCAG 2.2 AA in mind. This project does not claim conformance.

What the code does today:

- Semantic landmarks, one `h1` per page, a skip link, and a visible focus ring.
- Full keyboard operation, including `Alt + H` for the hands-free menu and per-action shortcuts.
- Live regions for hands-free status and toast messages.
- Text size, line spacing, contrast, dyslexia font, distraction-free mode and a reading ruler.
- Read-aloud on job pages and on the Passport, with captions for spoken output.
- Dark mode and a high-contrast theme.

What was tested, and how:

- `npm run typecheck`, `npm run lint`, `npm test` (423 tests) and `npm run build` pass.
- The home page, job list, job page and privacy page were loaded and read in this repository's dev
  server.
- Automated tests cover focus order in the hands-free bar, gaze target filtering, calibration
  validation and voice parsing.

Known gaps:

- No audit with disabled users has been run for this submission.
- Hand and Eye modes were not measured for accuracy.
- The employer page and admin approval flow were not clicked through end to end.

## FAQ

**Who pays for it?** Nobody, in this project. It runs locally with no paid service. A deployment
would need a database and, optionally, a Gemini key.

**How are employers approved?** A new employer account is `pending`. An account listed in
`ADMIN_EMAILS` opens **Employer portal** and uses **Employer approvals** to approve or reject the
company. Only approved companies can publish.

**What does the camera do with video?** Hand and eye tracking run in the browser. Frames are not
uploaded and not saved.

**What can the page scan not detect?** It checks HTML basics: language, title, headings, image alt
text, form labels and accessible names. It cannot see keyboard traps, colour contrast, motion, or
how a real screen reader reads the page.

**Why does the match score ignore disability?** So a disability can never lower a score or rank a
candidate. Fit with your access needs is shown separately, as the Passport.

**Can I delete my data?** Your saved jobs and settings are in `localStorage`; clear site data to
remove them. Server records live in the local database file you control.

## Tech stack

- **Framework:** TanStack Start with TanStack Router, React 19, TypeScript.
- **Build:** Vite 8, Tailwind CSS 4, Radix UI primitives, lucide icons.
- **Data:** better-sqlite3 by default, MongoDB Atlas optional.
- **Auth:** email and password with scrypt hashing, optional WebAuthn passkeys.
- **Devices:** MediaPipe Tasks Vision for hand and face landmarks, Web Speech API for voice.
- **AI (optional):** Gemini 2.5 Flash through a server function.
- **Tests:** Vitest with jsdom.

## Project structure

```
.
├── .github/workflows/ci.yml     Lint, typecheck, test and build on Node 22
├── docs/
│   ├── banner.svg               README banner
│   ├── DEMO.md                  Two-browser employer-to-candidate script
│   ├── DEPLOY.md                Node server with SQLite, or MongoDB Atlas
│   ├── USER-GUIDE.md            Full feature guide and 5-minute tour
│   └── GITHUB-SETUP.md          Repository "About" text, topics, social preview
├── data/                        Local SQLite database (ableo-auth.sqlite, created on first run)
├── public/                      favicon and robots.txt
├── scripts/build.sh             Build helper
├── src/
│   ├── components/              UI: passport, job card, hands-free, resume, employer
│   ├── hooks/                   Browser hooks
│   ├── lib/
│   │   ├── gestures/            Hand tracking and dwell click
│   │   ├── eye-tracking/        Gaze estimation, calibration, scroll bands
│   │   ├── hands-free/          Shared actions and keyboard shortcuts
│   │   ├── voice/               Command parser, fuzzy match, speech hook
│   │   └── *.server.ts          Database, auth, mailer, Passport server logic
│   ├── routes/                  File-based routes
│   ├── styles.css               Tailwind theme and base styles
│   └── server.ts                SSR entry
├── tests/                       Vitest suites
├── package.json
└── vite.config.ts
```

Routes: `/`, `/dashboard`, `/jobs`, `/jobs/:jobId`, `/apply/:jobId`, `/applications`, `/saved`,
`/profile`, `/resume-builder`, `/resume-match`, `/employer`, `/employer/post`, `/employer/jobs`,
`/employer/questions`, `/privacy`, `/login`.

## Testing

```bash
npm test
```

Last run in this repository: **32 test files, 423 tests, all passing** (about 10 seconds). The
suites cover the Passport, trust levels, matching, search, commute scoring, auth, route access, the
resume parser, the voice parser with misheard phrases, hand gestures, eye gaze and hands-free focus.

## What's next

- Regional-language support for search, the Passport and voice commands.
- An audit with disabled users, and published results.
- Accuracy measurement for Hand and Eye modes on a fixed set of laptops and webcams.
- Employer verification beyond a manual approval step.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Keep the behaviour of the Passport, trust levels and voice
parser covered by tests.

## License

MIT. See [LICENSE](LICENSE).
