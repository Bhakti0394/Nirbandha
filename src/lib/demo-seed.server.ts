import { getDatabase } from "./auth.server";
import { ensureSqliteTables } from "./jobs.server";
import { ensurePassportTables } from "./passport.server";
import { ensureFeedbackTable } from "./feedback.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";

/**
 * Sample listings so the publicly browsable app is not empty.
 *
 * They are illustrative, not real companies, and are labelled "Sample listing"
 * everywhere. Each has a stable id (demo-job-<key>), so seeding twice never
 * creates duplicates. Set ABLEO_SEED_DEMO=false to disable seeding.
 */

type DemoJob = {
  key: string;
  employerName: string;
  email: string;
  company: string;
  title: string;
  city: string;
  workMode: "Remote" | "Hybrid" | "On-site";
  employment: "Full-time" | "Part-time" | "Internship" | "Contract";
  experience: "Fresher" | "0-2 years" | "2-5 years" | "5+ years";
  salary: string;
  description: string;
  skills: string[];
  inclusion: string[];
  access: string[];
  answers?: { need: string; status: "met" | "not_met"; source: string }[];
};

const DAY = 24 * 60 * 60 * 1000;
const answersSource = (detail: string) => `${detail} (checked with the hiring team)`;

const DEMO_JOBS: DemoJob[] = [
  {
    key: "meridian-backend",
    employerName: "Ananya Rao",
    email: "demo.meridian@nirbandha.example",
    company: "Meridian Systems",
    title: "Backend Engineer (Node.js)",
    city: "Pune",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹12–18 LPA",
    description:
      "Own backend services for Meridian's logistics platform, from API design to production reliability. The team documents decisions in writing and shares meeting agendas a day ahead.",
    skills: ["Node.js", "PostgreSQL", "REST APIs", "Git"],
    inclusion: ["equal_opportunity", "gender_neutral_facilities"],
    access: ["captioned_meetings", "flexible_hours", "screen_reader", "accessible_application"],
    answers: [
      {
        need: "step_free_access",
        status: "met",
        source: answersSource("Pune office has step-free entry and lift access to the third floor"),
      },
      {
        need: "written_instructions",
        status: "met",
        source: answersSource(
          "Take-home brief is sent as a written document with a 48-hour window",
        ),
      },
    ],
  },
  {
    key: "kaveri-analyst",
    employerName: "Rohit Menon",
    email: "demo.kaveri@nirbandha.example",
    company: "Kaveri Analytics",
    title: "Data Analyst",
    city: "Chennai",
    workMode: "Remote",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹6–9 LPA",
    description:
      "Turn product and marketing data into decisions for retail clients across South India. Work is fully remote with asynchronous weekly reporting.",
    skills: ["SQL", "Excel", "Data Visualisation"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: ["remote_work", "written_instructions", "quiet_workspace", "screen_reader"],
    answers: [
      {
        need: "captioned_meetings",
        status: "not_met",
        source: answersSource(
          "Client calls run on a platform without live captions; transcripts follow later",
        ),
      },
    ],
  },
  {
    key: "bluepeak-success",
    employerName: "Farah Khan",
    email: "demo.bluepeak@nirbandha.example",
    company: "BluePeak SaaS",
    title: "Customer Success Executive",
    city: "Mumbai",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹7–10 LPA",
    description:
      "Own renewals and adoption for mid-market accounts. BluePeak publishes its interview format and assessment criteria in advance.",
    skills: ["Account management", "Communication", "SaaS"],
    inclusion: ["lgbtq_policy", "gender_neutral_facilities", "equal_opportunity"],
    access: [
      "captioned_meetings",
      "accessible_interview",
      "written_instructions",
      "flexible_hours",
      "screen_reader",
      "step_free_access",
    ],
  },
  {
    key: "nimbus-support",
    employerName: "Vikram Shetty",
    email: "demo.nimbus@nirbandha.example",
    company: "Nimbus Telecom Services",
    title: "Customer Support Associate",
    city: "Coimbatore",
    workMode: "Remote",
    employment: "Full-time",
    experience: "Fresher",
    salary: "₹2.8–3.6 LPA",
    description:
      "Support broadband customers over chat and voice with clear, patient troubleshooting. Shifts are fixed and published two weeks ahead.",
    skills: ["Communication", "English", "Tamil"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: ["remote_work", "text_communication", "assistive_tech", "captioned_meetings"],
  },
  {
    key: "pixelmint-designer",
    employerName: "Meera Iyer",
    email: "demo.pixelmint@nirbandha.example",
    company: "Pixelmint Design",
    title: "UI/UX Designer",
    city: "Bengaluru",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹10–15 LPA",
    description:
      "Design accessible product experiences for healthcare and education clients. The studio runs critique sessions with written notes and no cold calling.",
    skills: ["Figma", "Interaction design", "Design systems"],
    inclusion: ["lgbtq_policy", "gender_neutral_facilities", "equal_opportunity"],
    access: ["accessible_workplace", "captioned_meetings", "quiet_workspace"],
    answers: [
      {
        need: "written_instructions",
        status: "met",
        source: answersSource(
          "Design exercise is delivered as a written brief with no timed component",
        ),
      },
      {
        need: "flexible_hours",
        status: "met",
        source: answersSource("Core hours are 11:00–16:00 IST; the rest of the day is flexible"),
      },
    ],
  },
  {
    key: "saffron-operations",
    employerName: "Karthik Subramanian",
    email: "demo.saffron@nirbandha.example",
    company: "Saffron Logistics",
    title: "Operations Associate",
    city: "Chennai",
    workMode: "On-site",
    employment: "Full-time",
    experience: "Fresher",
    salary: "₹3–4.2 LPA",
    description:
      "Coordinate daily dispatch and delivery operations at the Chennai hub. Training is documented step by step.",
    skills: ["Coordination", "Excel", "Communication"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: ["step_free_access", "accessible_washrooms", "written_instructions"],
  },
  {
    key: "lantern-writer",
    employerName: "Sneha Kulkarni",
    email: "demo.lantern@nirbandha.example",
    company: "Lantern Content Studio",
    title: "Content Writer",
    city: "Remote (India)",
    workMode: "Remote",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹4–6 LPA",
    description:
      "Write clear long-form content for fintech and SaaS clients. The studio works asynchronously and shares feedback in writing.",
    skills: ["Writing", "Editing", "SEO basics"],
    inclusion: ["equal_opportunity", "lgbtq_policy", "inclusive_hiring"],
    access: ["remote_work", "screen_reader", "written_instructions", "flexible_hours"],
  },
  {
    key: "deccan-accounts",
    employerName: "Arjun Nair",
    email: "demo.deccan@nirbandha.example",
    company: "Deccan Finserv",
    title: "Accounts Executive",
    city: "Hyderabad",
    workMode: "On-site",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹3.5–5 LPA",
    description:
      "Handle daily accounting entries, reconciliations and GST filings. The office has step-free access and reserved parking.",
    skills: ["Tally", "Accounting", "Excel"],
    inclusion: ["equal_opportunity", "gender_neutral_facilities"],
    access: ["accessible_workplace", "step_free_access", "written_instructions"],
  },
  {
    key: "vistara-talent",
    employerName: "Priyanka Das",
    email: "demo.vistara@nirbandha.example",
    company: "Vistara Talent Partners",
    title: "Talent Acquisition Specialist",
    city: "Remote (India)",
    workMode: "Remote",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹8–12 LPA",
    description:
      "Hire technology talent for startups with inclusive, structured interviews. Interview questions and rubrics are shared with candidates in advance.",
    skills: ["Sourcing", "Interviewing", "Stakeholder management"],
    inclusion: ["inclusive_hiring", "lgbtq_policy", "equal_opportunity"],
    access: ["remote_work", "captioned_meetings", "accessible_interview", "flexible_hours"],
    answers: [
      {
        need: "extended_time_assessments",
        status: "met",
        source: answersSource("Assessment time can be extended on request; no approval needed"),
      },
    ],
  },
  {
    key: "indus-python",
    employerName: "Neha Verma",
    email: "demo.indus@nirbandha.example",
    company: "Indus Digital Labs",
    title: "Software Developer (Python)",
    city: "Hyderabad",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹14–20 LPA",
    description:
      "Build backend services and internal tools for enterprise clients. The team holds written stand-ups and records every meeting.",
    skills: ["Python", "Django", "SQL"],
    inclusion: ["equal_opportunity", "gender_neutral_facilities"],
    access: ["accessible_application", "keyboard_friendly", "captioned_meetings", "flexible_hours"],
  },
  {
    key: "aether-cloud",
    employerName: "Ishaan Kapoor",
    email: "demo.aether@nirbandha.example",
    company: "Aether Cloud Networks",
    title: "Cloud Support Associate",
    city: "Chennai",
    workMode: "Remote",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹7.5–12 LPA",
    description:
      "Maintain cloud deployments and server health in a writing-first team. Work is asynchronous with no fixed daily meeting time.",
    skills: ["Linux", "Docker", "Python"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: [
      "flexible_hours",
      "remote_work",
      "rest_breaks",
      "leave_flexibility",
      "text_communication",
      "accessible_interview",
    ],
  },
  {
    key: "ethos-designer",
    employerName: "Tara Bose",
    email: "demo.ethos@nirbandha.example",
    company: "Ethos Design Studio",
    title: "Inclusive UX Designer",
    city: "Pune",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹11–17 LPA",
    description:
      "Design clear and accessible digital products. The studio has step-free access, quiet rooms and a written design review process.",
    skills: ["Figma", "Design systems", "User research"],
    inclusion: ["equal_opportunity", "inclusive_hiring", "gender_neutral_facilities"],
    access: [
      "step_free_access",
      "accessible_washrooms",
      "quiet_workspace",
      "plain_language",
      "written_instructions",
      "extended_time_assessments",
    ],
  },
  {
    key: "signwave-support",
    employerName: "Ritu Sharma",
    email: "demo.signwave@nirbandha.example",
    company: "SignWave Communications",
    title: "Community Support Specialist (Sign Language)",
    city: "Delhi",
    workMode: "Remote",
    employment: "Full-time",
    experience: "Fresher",
    salary: "₹4–6 LPA",
    description:
      "Support customers over Indian Sign Language video and text chat. Training is fully visual and written.",
    skills: ["Indian Sign Language", "Written English", "Customer care"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: ["sign_interpreter", "captioned_meetings", "text_communication", "remote_work"],
    answers: [
      {
        need: "captioned_meetings",
        status: "met",
        source: answersSource("All team meetings have live captions and a written summary"),
      },
    ],
  },
  {
    key: "neurocraft-talent",
    employerName: "Aditya Menon",
    email: "demo.neurocraft@nirbandha.example",
    company: "NeuroCraft Pathways",
    title: "Recruitment Coordinator",
    city: "Hyderabad",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹9–15 LPA",
    description:
      "Coordinate inclusive hiring programmes. Every interview uses a shared question list and a clear scoring guide.",
    skills: ["Recruiting", "Scheduling", "Written communication"],
    inclusion: ["equal_opportunity", "inclusive_hiring", "gender_neutral_facilities"],
    access: [
      "plain_language",
      "clear_interview_formats",
      "quiet_workspace",
      "written_instructions",
      "extended_time_assessments",
    ],
  },
  {
    key: "saffron-manager",
    employerName: "Karthik Subramanian",
    email: "demo.saffron@nirbandha.example",
    company: "Saffron Logistics",
    title: "Operations Manager",
    city: "Bengaluru",
    workMode: "On-site",
    employment: "Full-time",
    experience: "5+ years",
    salary: "₹16–22 LPA",
    description:
      "Lead the Bengaluru hub team. The office has accessible meeting rooms, but the upper floor has stairs only.",
    skills: ["Operations management", "Team leadership", "Analytics"],
    inclusion: ["equal_opportunity", "gender_neutral_facilities", "lgbtq_policy"],
    access: ["accessible_workplace", "captioned_meetings", "accessible_interview"],
    answers: [
      {
        need: "step_free_access",
        status: "not_met",
        source: answersSource("Meeting rooms are on a floor that is reached by stairs only"),
      },
    ],
  },
  {
    key: "nimbus-parttime",
    employerName: "Vikram Shetty",
    email: "demo.nimbus@nirbandha.example",
    company: "Nimbus Telecom Services",
    title: "Support Engineer (Voice and Email)",
    city: "Remote (India)",
    workMode: "Remote",
    employment: "Part-time",
    experience: "0-2 years",
    salary: "₹18,000–24,000/month",
    description:
      "Part-time technical support with fixed evening shifts. Answers are sent by email and chat.",
    skills: ["Troubleshooting", "Communication", "Networking basics"],
    inclusion: ["inclusive_hiring", "equal_opportunity"],
    access: ["remote_work", "flexible_hours", "screen_reader", "assistive_tech"],
    answers: [
      {
        need: "sign_interpreter",
        status: "not_met",
        source: answersSource(
          "We do not have a sign-language interpreter for team meetings at this time",
        ),
      },
    ],
  },
  {
    key: "finserv-analyst",
    employerName: "Arjun Nair",
    email: "demo.finserv@nirbandha.example",
    company: "Deccan Finserv",
    title: "Financial Analyst",
    city: "Mumbai",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "2-5 years",
    salary: "₹11–16 LPA",
    description:
      "Build financial models and business cases for the corporate finance team. The team shares all review notes in writing.",
    skills: ["Financial modelling", "Excel", "MIS"],
    inclusion: ["equal_opportunity"],
    access: ["accessible_workplace", "captioned_meetings", "flexible_hours", "screen_reader"],
  },
  {
    key: "pixelforge-qa",
    employerName: "Sara Fernandes",
    email: "demo.pixelforge@nirbandha.example",
    company: "PixelForge Games",
    title: "QA Analyst",
    city: "Remote (India)",
    workMode: "Remote",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹5–8 LPA",
    description:
      "Test games and report bugs. This employer has not listed any access information yet.",
    skills: ["Manual testing", "Bug reports", "Attention to detail"],
    inclusion: ["equal_opportunity"],
    access: [],
  },
  {
    key: "sunhill-social",
    employerName: "Rohit Kulkarni",
    email: "demo.sunhill@nirbandha.example",
    company: "Sunhill Media",
    title: "Social Media Executive",
    city: "Ahmedabad",
    workMode: "Hybrid",
    employment: "Full-time",
    experience: "0-2 years",
    salary: "₹3.6–5 LPA",
    description:
      "Plan social content for three brand accounts. The team shares calendars and feedback in writing.",
    skills: ["Social media", "Copywriting", "Canva"],
    inclusion: ["equal_opportunity", "lgbtq_policy"],
    access: ["accessible_application", "screen_reader", "flexible_hours"],
  },
  {
    key: "orbit-ops",
    employerName: "Kavya Rao",
    email: "demo.orbit@nirbandha.example",
    company: "Orbit Commerce",
    title: "Back Office Associate",
    city: "Jaipur",
    workMode: "On-site",
    employment: "Full-time",
    experience: "Fresher",
    salary: "₹2.6–3.4 LPA",
    description:
      "Check order data and fix mismatches. This employer has not answered any access questions yet.",
    skills: ["Data entry", "Excel", "Attention to detail"],
    inclusion: ["equal_opportunity", "inclusive_hiring"],
    access: [],
  },
];

const DEMO_CANDIDATE = {
  name: "Demo Candidate",
  email: "demo.candidate@nirbandha.example",
};

let seeding: Promise<void> | null = null;

export function ensureDemoEmployersSeeded(): Promise<void> {
  if (process.env["ABLEO_SEED_DEMO"] === "false") return Promise.resolve();
  if (!seeding) {
    seeding = seed().catch((error) => {
      console.warn("Demo employer seeding skipped:", error);
      seeding = null;
    });
  }
  return seeding;
}

/** Runs the seed now, without the once-per-process cache. Used by tests. */
export function seedDemoNow(): Promise<void> {
  if (process.env["ABLEO_SEED_DEMO"] === "false") return Promise.resolve();
  return seed();
}

async function seed(): Promise<void> {
  if (isMongoConfigured()) {
    await seedMongo();
    return;
  }
  await seedSqlite();
}

async function seedSqlite(): Promise<void> {
  await ensureSqliteTables();
  await ensurePassportTables();
  await ensureFeedbackTable();
  const db = await getDatabase();

  // Unusable but correctly-sized password hash, so a login attempt fails
  // cleanly instead of hitting a length mismatch.
  const demoHash = "0".repeat(128);
  const upsertUser = db.prepare(
    `INSERT INTO users (full_name, email, role, password_hash, password_salt, email_verified, company_name, employer_status)
     VALUES (?, ?, ?, ?, 'demo', 1, ?, ?)
     ON CONFLICT(email) DO UPDATE SET
       full_name = excluded.full_name,
       company_name = excluded.company_name,
       employer_status = excluded.employer_status`,
  );
  upsertUser.run(DEMO_CANDIDATE.name, DEMO_CANDIDATE.email, "candidate", demoHash, "", "pending");
  const candidateRow = db
    .prepare("SELECT id FROM users WHERE email = ?")
    .get(DEMO_CANDIDATE.email) as { id: number };
  const candidateId = candidateRow.id;

  // Stable ids + ON CONFLICT DO NOTHING: seeding twice gives the same rows.
  const insertJob = db.prepare(
    `INSERT INTO employer_jobs
     (id, employer_id, title, company, description, location, work_mode, employment_type,
      experience_level, skills, salary_range, accessibility_features, inclusion_features,
      status, created_at, updated_at, work_details, application_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, '{"duties":"","support":{}}', '')
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertAnswer = db.prepare(
    `INSERT INTO job_access_answers (id, job_id, need, status, source, employer_id, answered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(job_id, need) DO NOTHING`,
  );
  const insertApplication = db.prepare(
    `INSERT INTO job_applications
     (id, job_id, candidate_id, candidate_name, candidate_email, resume_name, resume_text,
      cover_letter, accommodations, accommodation_note, share_accommodations, match_score, status,
      created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'demo-resume.pdf', '', 'Demo application for seeded data.',
      '["Captioned meetings"]', '', 1, 70, 'Applied', ?, ?)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertFeedback = db.prepare(
    `INSERT INTO accessibility_feedback
     (id, job_id, company, candidate_id, ratings, barriers, note, anonymous, created_at)
     VALUES (?, ?, ?, ?, '{"application":4,"interview":5,"communication":4,"assessment":3}', '[]',
      'Demo feedback from a seeded application.', 1, ?)
     ON CONFLICT(id) DO NOTHING`,
  );
  const insertVote = db.prepare(
    `INSERT INTO job_access_answer_votes (id, job_id, need, candidate_id, vote, note, created_at)
     VALUES (?, ?, ?, ?, ?, 'Demo confirmation.', ?)
     ON CONFLICT(job_id, need, candidate_id) DO NOTHING`,
  );

  const now = Date.now();
  DEMO_JOBS.forEach((demo, index) => {
    const createdAt = new Date(now - (index + 1) * DAY).toISOString();
    upsertUser.run(demo.employerName, demo.email, "employer", demoHash, demo.company, "approved");
    const employerRow = db.prepare("SELECT id FROM users WHERE email = ?").get(demo.email) as {
      id: number;
    };
    const userId = employerRow.id;
    const jobId = `demo-job-${demo.key}`;
    insertJob.run(
      jobId,
      String(userId),
      demo.title,
      demo.company,
      demo.description,
      demo.workMode === "Remote" ? "Remote (India)" : demo.city,
      demo.workMode,
      demo.employment,
      demo.experience,
      JSON.stringify(demo.skills),
      demo.salary,
      JSON.stringify(demo.access.map((key) => ({ key, status: "employer-provided" }))),
      JSON.stringify(demo.inclusion),
      createdAt,
      createdAt,
    );
    demo.answers?.forEach((answer, answerIndex) => {
      insertAnswer.run(
        `demo-answer-${demo.key}-${answerIndex}`,
        jobId,
        answer.need,
        answer.status,
        answer.source,
        String(userId),
        new Date(now - DAY).toISOString(),
      );
    });
  });

  // Two applications with feedback give the demo real candidate confirmations,
  // and one confirmation of an employer answer.
  const first = DEMO_JOBS[0];
  const second = DEMO_JOBS[1];
  if (first && second) {
    const applications: [string, string, string][] = [
      [`demo-app-1`, `demo-job-${first.key}`, first.company],
      [`demo-app-2`, `demo-job-${second.key}`, second.company],
    ];
    applications.forEach(([id, jobId, company], index) => {
      const when = new Date(now - (index + 1) * 12 * 60 * 60 * 1000).toISOString();
      insertApplication.run(
        id,
        jobId,
        String(candidateId),
        DEMO_CANDIDATE.name,
        DEMO_CANDIDATE.email,
        when,
        when,
      );
      insertFeedback.run(`demo-fb-${index}`, jobId, company, String(candidateId), when);
    });
    insertVote.run(
      "demo-vote-1",
      `demo-job-${first.key}`,
      "step_free_access",
      String(candidateId),
      "confirm",
      new Date(now - 6 * 60 * 60 * 1000).toISOString(),
    );
  }
}

async function seedMongo(): Promise<void> {
  const mongo = await getMongoDb();
  const now = Date.now();
  const upsert = (collection: string, key: Record<string, unknown>, doc: Record<string, unknown>) =>
    mongo.collection(collection).updateOne(key, { $setOnInsert: doc }, { upsert: true });

  await upsert(
    "users",
    { email: DEMO_CANDIDATE.email },
    {
      fullName: DEMO_CANDIDATE.name,
      email: DEMO_CANDIDATE.email,
      role: "candidate",
      passwordHash: "0".repeat(128),
      passwordSalt: "demo",
      emailVerified: true,
      companyName: "",
      employerStatus: "pending",
      createdAt: new Date(now - 30 * DAY),
    },
  );
  const candidate = await mongo
    .collection("users")
    .findOneAndUpdate(
      { email: DEMO_CANDIDATE.email },
      {},
      { upsert: true, returnDocument: "after" },
    );

  const userIds: string[] = [];
  for (const demo of DEMO_JOBS) {
    await upsert(
      "users",
      { email: demo.email },
      {
        fullName: demo.employerName,
        email: demo.email,
        role: "employer",
        passwordHash: "0".repeat(128),
        passwordSalt: "demo",
        emailVerified: true,
        companyName: demo.company,
        employerStatus: "approved",
        createdAt: new Date(now - 30 * DAY),
      },
    );
    const user = await mongo.collection("users").findOne({ email: demo.email });
    userIds.push(String(user?._id));
  }

  const jobIds: string[] = [];
  for (const [index, demo] of DEMO_JOBS.entries()) {
    const jobId = `demo-job-${demo.key}`;
    const createdAt = new Date(now - (index + 1) * DAY);
    await upsert(
      "employer_jobs",
      { id: jobId },
      {
        id: jobId,
        employerId: userIds[index],
        title: demo.title,
        company: demo.company,
        description: demo.description,
        location: demo.workMode === "Remote" ? "Remote (India)" : demo.city,
        workMode: demo.workMode,
        employmentType: demo.employment,
        experienceLevel: demo.experience,
        skills: demo.skills,
        salaryRange: demo.salary,
        accessibilityFeatures: demo.access.map((key) => ({ key, status: "employer-provided" })),
        inclusionFeatures: demo.inclusion,
        status: "published",
        createdAt: createdAt.toISOString(),
        updatedAt: createdAt.toISOString(),
        workDetails: { duties: "", support: {} },
        applicationUrl: "",
      },
    );
    jobIds.push(jobId);
    for (const [answerIndex, answer] of (demo.answers ?? []).entries()) {
      await upsert(
        "job_access_answers",
        { jobId, need: answer.need },
        {
          id: `demo-answer-${demo.key}-${answerIndex}`,
          jobId,
          need: answer.need,
          status: answer.status,
          source: answer.source,
          employerId: userIds[index],
          answeredAt: new Date(now - DAY).toISOString(),
        },
      );
    }
  }

  const first = DEMO_JOBS[0];
  const second = DEMO_JOBS[1];
  const pairs: [string, string][] = [];
  if (first) pairs.push([jobIds[0]!, first.company]);
  if (second) pairs.push([jobIds[1]!, second.company]);
  for (const [index, [jobId, company]] of pairs.entries()) {
    const when = new Date(now - (index + 1) * 12 * 60 * 60 * 1000).toISOString();
    await upsert(
      "job_applications",
      { id: `demo-app-${index + 1}` },
      {
        id: `demo-app-${index + 1}`,
        jobId,
        candidateId: String(candidate?._id),
        candidateName: DEMO_CANDIDATE.name,
        candidateEmail: DEMO_CANDIDATE.email,
        resumeName: "demo-resume.pdf",
        resumeText: "",
        coverLetter: "Demo application for seeded data.",
        accommodations: ["Captioned meetings"],
        accommodationNote: "",
        shareAccommodations: true,
        matchScore: 70,
        status: "Applied",
        createdAt: when,
        updatedAt: when,
      },
    );
    await upsert(
      "accessibility_feedback",
      { id: `demo-fb-${index}` },
      {
        id: `demo-fb-${index}`,
        jobId,
        company,
        candidateId: String(candidate?._id),
        ratings: { application: 4, interview: 5, communication: 4, assessment: 3 },
        barriers: [],
        note: "Demo feedback from a seeded application.",
        anonymous: true,
        createdAt: when,
      },
    );
  }
  if (first) {
    await upsert(
      "job_access_answer_votes",
      { jobId: jobIds[0]!, need: "step_free_access", candidateId: String(candidate?._id) },
      {
        id: "demo-vote-1",
        jobId: jobIds[0]!,
        need: "step_free_access",
        candidateId: String(candidate?._id),
        vote: "confirm",
        note: "Demo confirmation.",
        createdAt: new Date(now - 6 * 60 * 60 * 1000).toISOString(),
      },
    );
  }
}
