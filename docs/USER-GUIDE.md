# Nirbandha user guide

**Work, without barriers.** — Know before you apply.

This guide uses the exact labels you see on screen. Every page is at the same address you start
with, for example `http://localhost:8080/`.

## A 5-minute tour

1. Open `/`. Read the tagline and the hero. Press **Find Accessible Jobs**.
2. On `/jobs`, type `developer` in the search box. Add one filter under **Accessibility support**,
   for example "Screen reader friendly".
3. Open the first result with **View job**. The header card shows the job title, the company, the
   fit ring, **Your verdict**, **Apply now**, **Save job**, **Listen to this job** and
   **Accessible view**.
4. Read the right column: **Accessibility Passport** says "X of N confirmed" and gives each need a
   status, source and date. Below it, **Skills match** shows how many required skills you list.
5. Press **Ask the employer** in the verdict bar, the Passport card or a job card to jump to the
   **Questions about this job** composer with an unknown need preselected. Press **Alt + R** to hear
   the Passport.
6. Open **Accessibility details** to see only what the employer stated, and **Prepare to apply**
   for your skills gaps, questions to ask and a 6-item checklist.
7. Press the **Hands-free** button at the bottom of the screen. Try Hand, Eye or Voice, one at a
   time. Press it again to release the camera and microphone.
8. Open the footer link **Privacy**. Read **Privacy preview** and the India rights guide under
   **Rights & Protections in India (RPwD Act 2016)**.
9. Press the **?** button in the header for the accessibility and privacy guide, or the account
   menu → **Resume** → **Build a resume** to make an accessible resume.

## Home dashboard

- **What it is:** the page after sign-in, at `/` and `/dashboard`. It shows your access needs at a
  glance, what changed since your last visit, matched roles and the hands-free controls.
- **Who uses it:** candidates. Signed-out visitors see the same page with a **Create an account**
  card instead of the live cards.
- **Steps:**
  1. Sign in as a candidate. The header shows **Dashboard** as the active tab.
  2. Read the hero. Press **Find accessible jobs** to open `/jobs`, or **Set my access needs** to
     choose your needs in a dialog, then press **Save my needs**.
  3. In **Since you were last here**, read the dark teal card for the latest employer answer to
     your question, **New for you** for how many jobs posted since your last visit fit your needs,
     and **Your resume** for how many of the 8 Resume Builder questions have an answer.
  4. Press **Continue by voice** in the resume card to open the Resume Builder in Speak mode. With
     no answers yet the card shows **Start your resume** instead.
  5. In **Roles that fit you**, press **Ask employer** to open the job's question box or **View
     job** to open the job page. Press **See all N jobs** to open `/jobs`.
  6. In **No mouse? No problem.** press **Try hand control**, **Try eye control** or **Try voice
     control**. Press the same button again, now **Turn off hand control** and so on, to stop it.
     Only one mode runs at a time.
- **What you see:** the answer card names the company and the change, for example "Quiet workspace
  is now Met". Each role card shows a fit ring with the confirmed count from the Passport. Mode
  status reads **Off** or **On**.
- **Limits:** the hero Passport card is a sample, tagged **Sample**, and its three chips are tagged
  **Example**. **New for you** counts jobs only from the second visit on the same device. The resume
  count needs answers saved in your profile.

## Sign up and sign in as a candidate

- **What it is:** one account with a candidate portal and an employer portal.
- **Who uses it:** everyone.
- **Where:** `/login`, or **Sign in** in the header.
- **Steps:**
  1. Open `/login`.
  2. Choose the **User portal** tab.
  3. Choose **Create your account**.
  4. Enter your full name, email and a password of at least 8 characters.
  5. Press the create button.
  6. If `REQUIRE_EMAIL_VERIFICATION=true`, enter the 6-digit code. Otherwise you are signed in.
- **What you see:** the header shows your first name and the account menu opens with **Profile &
  Resume**, **My Applications**, **Saved Roles** and **Resume**.
- **Limits:** the demo accounts use the public password `demo1234`. Create your own account for a
  real application. Passkeys need a device with a platform authenticator; you can skip setup with
  **Skip biometric sign-in for now**.

## Sign up and sign in as an employer

- **What it is:** an employer account tied to a company, reviewed by an admin.
- **Who uses it:** companies that post roles.
- **Where:** `/login` → **Employer portal** tab.
- **Steps:**
  1. Register with your work email, a password and your company name.
  2. Sign in. The employer portal shows **Company verification pending**.
  3. Ask an admin to approve the company. An admin is an email listed in `ADMIN_EMAILS`.
  4. The admin opens `/employer`, finds **Employer approvals**, and presses **Approve**.
  5. Reload the employer portal.
- **What you see:** the amber "Company verification pending" panel disappears and **Post a job**
  becomes usable.
- **Limits:** job posting, editing and publishing are blocked until approval. Admins can also
  **Reject** a company.

## Accessibility profile and settings

- **What it is:** your access needs, and the visual and reading settings for the whole site.
- **Who uses it:** candidates, and anyone who needs a calmer page.
- **Where:** needs are in `/profile`. Settings are in the accessibility button in the header, or the
  footer link **Accessibility settings**.
- **Steps:**
  1. In `/profile`, choose the support you need. Every job then shows those needs in the Passport.
  2. Open the accessibility panel and pick a **Profiles** entry — **Vision**, **Motor**, **Hearing**
     or **Focus** — or set each option yourself.
  3. Under **Text and display**, set **Text size** (Normal, Large, Extra large), **Line spacing**,
     **Dyslexia Font** and **Distraction-Free**.
  4. Under **Contrast and colour**, choose **High Contrast**, **Light Mode** or **Dark Mode**.
  5. Under **Reading aids**, turn on **Reading Ruler** (resize with `Alt + Up` and `Alt + Down`) or
     **Live Subtitles**.
  6. To reset, set each switch back, or clear the site data for this address.
- **What you see:** changes apply at once and stay after a reload.
- **Limits:** settings are stored in this browser only. They do not follow you to another device.

## Job search and filters

- **What it is:** text search with accessibility filters, saving and read-aloud.
- **Who uses it:** candidates.
- **Where:** `/jobs`.
- **Steps:**
  1. Type a role, a skill or a city in the search box on the dark hero band, or press the microphone
     and speak. Press **Find jobs**.
  2. Your saved access needs show as chips under **Matching your needs**. Press **Edit** to change
     them.
  3. Open **Filters** (or the filter rail on a wide screen) and choose from **City**, **Job type**,
     **Work mode**, **Experience** and **Accessibility support**. Removable chips show the active
     filters; press **Clear all** to reset.
  4. Sort with **Sort: Best fit**. Press the **i** button to read how sorting works.
  5. Press a job title or **View job** to open the job.
  6. On the job page, press **Save job** to add it to **Saved** in the header.
  7. Press **Listen to this job** on the job page to hear the description.
- **What you see:** the result count changes as you type. **Job filters cleared.** appears after a
  reset. Sample listings are labelled **Sample listing**.
- **Limits:** filters only use what the employer stated. A missing answer shows as unknown, not as a
  match.

## Job detail page

- **What it is:** one page that answers "Should I apply?". The header card holds the job, the fit
  ring ("3/5 confirmed") and **Your verdict**. The verdict bar reads, for example, "Fits 3 of your 5
  access needs. 2 are not stated yet, so ask the employer before you apply."
- **Who uses it:** candidates.
- **Where:** open any job from `/jobs` (job title or **View job**).
- **Steps:**
  1. Read **Your verdict**. The colour follows the result: mint (all met), amber (some unknown) or
     red (some not met). An icon and the sentence always state the result too.
  2. Use the action row: **Apply now**, **Save job**, **Listen to this job** (read-aloud) and
     **Accessible view**.
  3. Read **About the role**. Empty sub-headings are hidden.
  4. Open **Accessibility details** to see what the employer stated, with source and date, plus one
     row for what is not stated yet. Press **Choose what to ask**.
  5. Open **Prepare to apply** for the skills gap, the questions to ask and a short checklist.
  6. Press **Edit needs** in the Passport to change your access needs.
- **What you see:** only **About the role** is open on load. At 390px a bottom bar keeps **Apply
  now** and **Ask employer** in reach.
- **Limits:** the page shows no compatibility percentage. Every count comes from the Accessibility
  Passport. Nothing is called verified.

## Accessibility Passport

- **What it is:** your stated needs checked against one job.
- **Who uses it:** candidates.
- **Where:** every job page, the card titled **Accessibility Passport** in the right column.
- **Steps:**
  1. If you have not chosen needs, press **Add your needs**.
  2. Read the heading: "X of N confirmed", then "N not met · N unknown".
  3. Read each need. The status says **Met**, **Not met** or **Unknown** with an icon.
  4. Read the source and date: for example "Employer claim · 14 December 2026" or
     "Listing · 14 December 2026".
  5. Press **Alt + R** (or the hands-free "Read Passport aloud" action) to hear the card.
- **What you see:** when at least one need is unknown, **Ask the employer** appears in the card and
  in the verdict bar. Both scroll to the composer in **Questions about this job** with the need
  preselected. When an employer answer arrives, the card updates on its own and briefly shows
  **Updated by an employer answer** (no animation under reduced motion).
- **Limits:** the Passport repeats what was stated. It is not an audit. **Unknown** is not a "no".
  A Hybrid or Remote listing meets **Remote or hybrid work** with source **Listing**.

### Source and date

**Source** names who provided the detail: the employer listing, or a candidate who applied. The date
is when it was saved. An old date means the answer may be out of date; ask again if it matters.

## Questions about this job (candidate Q&A)

- **What it is:** a public question and answer thread on every job page.
- **Who uses it:** anyone can read it. A signed-in candidate asks; the employer answers.
- **Where:** the **Questions about this job** section on `/jobs/<job id>`, under **About the role**.
- **Steps:**
  1. Read the thread. Each entry shows the question, "A candidate", a relative time, and either
     the employer answer (employer badge, company, date, answer text, and a chip such as
     "Passport updated: Keyboard-friendly application is now Met") or **Waiting for the employer**.
  2. To ask, sign in as a candidate. Signed-out visitors see **Sign in to ask**; after sign-in the
     app returns you to the same job and composer.
  3. Press **Ask the employer** in the verdict bar, the Passport card or the job card, or open the
     section yourself. The **Your question is about** chips list your unknown needs, plus
     **Something else**. The need you clicked from is preselected.
  4. Type your question (up to 500 characters, live counter) and press **Send question**.
  5. Wait on the page. An employer answer appears without a refresh (5-second poll while the tab is
     visible), the Passport card updates, and a screen reader hears "New answer from <company>".
  6. Use **Report** on a question to hide it until review.
- **What you see:** "Public to all candidates. No name shown." Your name, account, profile and
  access needs are never sent to the employer by the Q&A flow. Every entry shows "A candidate".
- **Limits:** a question needs 5 to 500 characters. Links are blocked ("Links are not allowed in
  questions."), basic profanity is blocked, and asking is rate limited to 5 questions per job per
  day and 20 questions per day in total. Sample listings have no employer inbox; the loop job
  serves real questions.

## Post a job (employer)

- **What it is:** a 3-step form that publishes a job with accessibility statements.
- **Who uses it:** approved employer accounts.
- **Where:** **Post a job** in the employer header, or `/employer/post`.
- **Steps:**
  1. **Role:** title, description, responsibilities (one per line), required and preferred skills,
     city, work mode (Remote, Hybrid or On-site), employment type, experience and salary range.
  2. **Accessibility:** for each of the 30 standard needs choose **Yes**, **No** or **Not sure yet**,
     and add an optional note (max 200 characters). Seven needs show first; **Show 23 more items**
     reveals the rest. Add the contact email for access questions. The preview card on the right
     uses the candidate components and says how many items are stated (for example "4/30").
  3. **Review and publish:** check the summary and the preview, then press **Publish job**.
  - **Save draft** keeps the job private. Drafts save automatically once the role fields are
    filled. **Back to role** / **Back to accessibility** move between steps.
- **What you see:** after publishing, the job appears in `/jobs` for signed-in and signed-out
  visitors with the tag **Posted by the employer** (sample listings keep **Sample listing**).
  Changing a statement later updates its stated date.
- **Limits:** server validation checks required fields, lengths and the work mode. A pending
  employer account can prepare a draft but cannot publish until an admin approves the company.

## My jobs (employer)

- **What it is:** the list of your jobs with status and open question counts.
- **Where:** **My jobs** in the employer header, or `/employer/jobs`.
- **Steps:** press **Edit** to reopen the 3-step form, **Publish** for a draft, **Unpublish** to
  return a published job to draft, **Close** to stop it, or **View job** to open the public page.
- **What you see:** each card shows **Draft**, **Published** or **Closed**, the stated count and a
  link such as "2 questions need an answer".

## Candidate questions inbox (employer)

- **What it is:** the inbox for answering public candidate questions.
- **Who uses it:** employer accounts, for their own jobs only.
- **Where:** **Questions** in the employer header (with a badge counting open questions), or
  `/employer/questions`.
- **Steps:**
  1. Use the counters (**need an answer** / **answered**), the pills (**Needs an answer**,
     **Answered**, **All**) and the job selector to filter. On mobile the list opens first; use
     **Back to questions** to return to it.
  2. Pick a question on the left. Read the question, the job, "A candidate", the time, the related
     need and its current state.
  3. Type the answer (plain text, max 600 characters, live counter).
  4. Under **What does this mean for the Passport?** choose **Met**, **Not met** or **Don't change**
     (default). If the need is currently Unknown you must choose Met or Not met before publishing.
     The green sentence says exactly what candidates will see.
  5. Tick **I confirm this answer is accurate. Nirbandha does not verify it.**
  6. Press **Save draft**, or **Publish answer**.
- **What you see:** publishing shows a toast and moves to the next open question. The answer
  appears in the public thread; with Met or Not met the Passport shows source **Employer answered**
  and today's date for every candidate, and the open count goes down.
- **Limits:** you never see who asked or their access needs. You can only read and answer
  questions for your own jobs. Questions from candidates arrive on their own within 5 seconds
  while the inbox tab is visible.

## Confirm or dispute a claim

- **What it is:** candidate evidence on top of an employer answer.
- **Who uses it:** only candidates who applied to that job.
- **Where:** under an answered need in the Passport.
- **Steps:**
  1. Apply to the job first.
  2. Open the job page again.
  3. Find an answered need.
  4. Press **Confirm** or **Dispute**.
- **What you see:** the toast "Thanks — your confirmation is now counted with the employer answer."
  and the counts update.
- **Limits:** one vote per need per candidate. More disputes than confirmations lower the trust
  level back to **Employer statement**.

## Before You Apply

- **What it is:** the old preparation dialog has been replaced by **Prepare to apply** on the job
  page. It shows the skills gap, the unknown needs to ask about and a 6-item checklist.
- **Who uses it:** candidates.
- **Where:** the **Prepare to apply** section on the job page.
- **Steps:**
  1. Open **Prepare to apply**.
  2. Read step 1 (skills match), step 2 (questions to ask) and step 3 (final checklist).
  3. Use **Ask the employer** in step 2 when there are unknown needs.
- **What you see:** three summary chips: "Skills: X of Y required", "N questions to ask" and
  "Checklist X of 6".
- **Limits:** the AI preparation summary is no longer on the job page. The section never invents an
  employer claim and cannot tell you whether the workplace is reachable for you.

## Application page scan (employers)

- **What it is:** a basic automated check of an application page's HTML.
- **Who uses it:** employers and admins.
- **Where:** **Employer portal** → **Your posted jobs** → the scan for a listing.
- **Steps:**
  1. Paste the **Application page URL**.
  2. Press **Run scan**.
  3. Read the number of issues and each finding.
  4. Fix the page, then run the scan again.
- **What you see:** "N issues found on <url>". With no critical failures the listing can earn
  **Basic checks passed**.
- **Limits:** it checks language, title, headings, image alt text, form labels and accessible names.
  It cannot detect keyboard traps, colour contrast, motion, or how a screen reader actually reads
  the page. **Basic checks passed** is not an accessibility audit.

## Applying with an accommodation request

- **What it is:** a five-step application with a support request you control.
- **Who uses it:** signed-in candidates.
- **Where:** **Apply now** on a job page.
- **Steps:**
  1. Complete **Personal Information**.
  2. In **Accessibility & Accommodation**, choose the support you need, for example "Accessible
     interview", "Captioned interview / live subtitles" or "Additional assessment time".
  3. Choose whether the request is shared with the employer. It is off by default.
  4. Complete **Identity & Name Preferences** and **Application Questions**.
  5. Check **Review & Submit** and submit.
- **What you see:** "Application submitted." and the role on `/applications` with the status
  **Under Review**.
- **Limits:** the employer sees the request only if you share it. Disability and gender identity are
  never sent.

## Resume builder and resume match

- **What it is:** build an accessible resume, or compare a resume with a job.
- **Who uses it:** candidates.
- **Where:** account menu → **Resume** → **Build a resume** or **Match a resume**; also `/profile` →
  **Export Accessible Resume**.
- **Steps:**
  1. Open **Build a resume** and fill the fields, or choose a sample persona.
  2. In `/profile`, press **Upload Resume (PDF, DOCX, TXT)** to import text.
  3. Open **Match a resume** and choose a target job.
  4. Read the match score, matched skills and missing skills.
  5. Press **Export Accessible Resume** to download a semantic HTML resume.
- **What you see:** a score with the skills that matched and the skills the role asks for.
- **Limits:** the score uses skills, experience and work preference. It never uses disability.

## Hands-free control

- **What it is:** hand gestures, eye gaze or voice for using the site without a mouse.
- **Who uses it:** anyone who cannot use a mouse or a keyboard comfortably.
- **Where:** the **Hands-free** button at the bottom of the screen, `Alt + H`, or the accessibility
  panel → **Hands-free setup**.
- **Steps:**
  1. Press **Hands-free** once. A status line announces that hands-free is on.
  2. Open **Hands-free setup** and choose **Use Hand mode**, **Use eye gaze** or **Use voice**.
  3. Allow the camera or the microphone when the browser asks.
  4. Use the mode.
  5. To switch mode, turn the current one off in the setup panel, then turn the next one on. Only one
     runs at a time.
  6. Press **Turn hands-free off** to release the camera and microphone.
- **What you see:** "Hand mode is on. Point with one finger.", "Eye mode is on. Look at a control and
  hold.", or "Voice is on. Say “Hey Janvi”, then a command."
- **Limits:** webcam based. Light, camera height, distance and background change the result. Not a
  medical device. Not a replacement for a screen reader.

### Eye calibration

1. Choose **Use eye gaze**.
2. Start calibration when the panel offers it.
3. Keep your whole face in the camera and follow the dots with your eyes.
4. Hold each dot steady until it moves on.
5. Read the result: **Calibration validated** or **Accuracy below target**.
6. If it misses the target, calibrate again, or keep the result with **Keep this calibration even
   though it missed the accuracy target**.
7. Press **Cancel calibration** at any point to stop.

### Hand mode quick reference

| Action | How                                        |
| ------ | ------------------------------------------ |
| Point  | Raise your index finger and move your hand |
| Click  | Hold the pointer still over a control      |
| Scroll | Hold two fingers up                        |
| Pause  | Make a fist                                |

### Eye mode quick reference

| Action | How                                           |
| ------ | --------------------------------------------- |
| Point  | Look at a control                             |
| Click  | Hold your gaze on it                          |
| Scroll | Use the scroll bands or the on-screen buttons |

### Voice quick reference

Say the wake word first: **Hey Janvi**, **Janvi** or **Computer**.

| Say                                                                | Result                                    |
| ------------------------------------------------------------------ | ----------------------------------------- |
| `help`                                                             | Lists the commands                        |
| `open jobs`                                                        | Opens `/jobs`                             |
| `go to dashboard`                                                  | Opens `/dashboard`                        |
| `open my profile`                                                  | Opens `/profile`                          |
| `my applications`                                                  | Opens `/applications`                     |
| `resume match`                                                     | Opens `/resume-match`                     |
| `employer portal`                                                  | Opens `/employer`                         |
| `privacy`                                                          | Opens `/privacy`                          |
| `go home`                                                          | Opens `/`                                 |
| `search for designer`                                              | Searches jobs                             |
| `type Mumbai`                                                      | Types into the focused field              |
| `clear search`                                                     | Clears the search box                     |
| `submit`                                                           | Submits the focused form                  |
| `next job` / `previous job`                                        | Moves through the results                 |
| `open job` / `open job 2` / `open the first job`                   | Opens a job                               |
| `click Save`                                                       | Clicks a control by its text              |
| `click 3`                                                          | Clicks the control with badge 3           |
| `show numbers` / `hide numbers`                                    | Turns the numbered badges on or off       |
| `scroll down` / `scroll up` / `scroll to top` / `scroll to bottom` | Scrolls the page                          |
| `go back` / `go forward` / `reload`                                | Browser history and reload                |
| `read page`                                                        | Reads the page aloud                      |
| `read passport`                                                    | Reads the Passport aloud                  |
| `stop reading`                                                     | Stops speech                              |
| `high contrast` / `dark mode` / `dyslexia font`                    | Changes display settings                  |
| `reading ruler` / `live captions` / `distraction free`             | Toggles a reading aid                     |
| `increase text` / `decrease text` / `normal font`                  | Changes text size                         |
| `accessibility`                                                    | Opens the accessibility panel             |
| `sleep` / `stop listening`                                         | Stops listening until you say **wake up** |
| `turn off voice`                                                   | Turns voice control off                   |

Voice also accepts near-misses, such as `open joe` for `open job`. When the match is weak, the panel
shows a **Did you mean** suggestion.

### Tips for Hand and Eye modes

- Sit so your face and hand are inside the camera frame.
- Keep the light in front of you, not behind you.
- Put the camera at eye level and about an arm's length away.
- Close other camera apps. Only one app can use the webcam at a time.
- If pointing drifts, recalibrate the eye mode, or reset the hand mode settings in **Hand options**.

## Employer portal

- **What it is:** register a company, post a job, answer questions and read applications.
- **Who uses it:** employers and admins.
- **Where:** **Post a job** in the header, or the account menu → **Employer Portal**.
- **Steps:**
  1. Register the company, then wait for admin approval.
  2. Open **Post a job** and fill **Job title**, **Company name**, **Location (city)**, work mode,
     employment type and skills.
  3. Under the accessibility section, mark each need as available, "Can discuss" or not specified.
     Answer honestly; the listing publishes exactly what you choose.
  4. Add the **Application page URL** and run the scan if you want the basic checks.
  5. Press the publish button. **Job published and live on Nirbandha** confirms it.
  6. Open **Candidate questions** and answer each one.
  7. Open **Applicants** to read applications.
- **What you see:** **Your posted jobs** with each status, and **Applicants** with job-related
  information only.
- **Limits:** an unapproved company cannot publish. Nirbandha never labels an employer "inclusive"
  on its own.

## Privacy and data controls

- **What it is:** the privacy page shows what is shared, what is private and what is never collected.
- **Who uses it:** everyone.
- **Where:** `/privacy`, the footer link **Privacy**, or the **?** button in the header
  (**Accessibility & Privacy Guide**). The page title is **My privacy**.
- **Steps:**
  1. Read **Profile information** and the **Privacy preview**.
  2. Change a sharing switch; the preview updates at once.
  3. Scroll to **Hand-Gesture Navigation & Camera Privacy** for the camera rule.
  4. Read **Rights & Protections in India (RPwD Act 2016)**.
  5. Use **Reset privacy settings** to return to the private-first defaults.
- **What you can export:** an accessible HTML resume from **Export Accessible Resume** in
  `/profile`.
- **What you can delete:** saved jobs and settings live in this browser; clear site data for this
  address. Server records live in the local database file, which you control.
- **Limits:** there is no account-deletion button in this build.

## Keyboard shortcuts

| Shortcut                  | Action                            |
| ------------------------- | --------------------------------- |
| `Alt + H`                 | Open or close the Hands-free menu |
| `Alt + D`                 | Save or unsave the current job    |
| `Alt + A`                 | Apply to the current job          |
| `Alt + P`                 | Pause or resume hand mode         |
| `Alt + G`                 | Open Hands-free settings          |
| `Alt + K`                 | Previous job                      |
| `Alt + J`                 | Next job                          |
| `Alt + O`                 | Open the highlighted job          |
| `Alt + R`                 | Read the Passport aloud           |
| `Alt + S`                 | Stop reading                      |
| `Alt + B`                 | Go back                           |
| `Alt + Up` / `Alt + Down` | Resize the reading ruler          |

These shortcuts do not fire while you type in a field.
