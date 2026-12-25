import { z } from "zod";
import { ObjectId } from "mongodb";
import { getSessionCookieToken, isUserAdmin } from "./auth.server";
import { isMongoConfigured, getMongoDb } from "./mongodb.server";
import { sendEmail } from "./mailer.server";
import type { AccountRole } from "./auth.functions";
import { workDetailsSchema, type WorkDetails } from "./work-support";
import { scoreJob } from "./matching";
import type {
  AccommodationConfirmationStatus,
  InterviewAccommodationConfirmation,
  Profile,
} from "./app-state";
import { CORE_NEEDS, isPositiveFeedbackRatings, type AccessAnswer } from "./passport";
import {
  employerJobToJob,
  type AccessFeature,
  type Employment,
  type ExperienceBand,
  type InclusionFeature,
  type Job,
  type WorkMode,
} from "./jobs-data";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Nirbandha has no independent accessibility verification programme, so the only
 * states an employer can produce are "employer-provided" and "not-specified".
 */
export type VerificationStatus = "employer-provided" | "not-specified";

export type EmployerStatus = "pending" | "approved" | "rejected";

export type AccessibilityFeatureEntry = {
  key: AccessFeature;
  status: VerificationStatus;
};

export type JobStatus = "draft" | "published" | "closed";

export type EmployerJob = {
  id: string;
  employerId: string;
  title: string;
  company: string;
  description: string;
  workDetails?: WorkDetails | undefined;
  location: string;
  workMode: WorkMode;
  employmentType: Employment;
  experienceLevel: ExperienceBand;
  skills: string[];
  salaryRange?: string | undefined;
  accessibilityFeatures: AccessibilityFeatureEntry[];
  inclusionFeatures: InclusionFeature[];
  /** Employer's own application page, used for the automated accessibility scan. */
  applicationUrl?: string | undefined;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  /** Public evidence attached when the listing is served to candidates. */
  accessAnswers?: AccessAnswer[];
  candidateConfirmations?: number;
  lastCandidateConfirmation?: string;
  audit?: {
    checkedAt: string;
    url: string;
    failures: number;
    critical: number;
    incomplete?: boolean;
  };
  answerConfirmations?: number;
  answerDisputes?: number;
  accessCommitment?: boolean;
};

export type ApplicationStatus =
  "Applied" | "Under Review" | "Shortlisted" | "Interview" | "Offer" | "Rejected";

export type StoredApplication = {
  id: string;
  jobId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  resumeName: string;
  resumeText: string;
  coverLetter: string;
  accommodations: string[];
  /** Candidate-authored request, stored only when the candidate shares it. */
  accommodationNote?: string | undefined;
  shareAccommodations: boolean;
  accommodationConfirmations?: InterviewAccommodationConfirmation[] | undefined;
  pronouns?: string | undefined;
  sharePronouns?: boolean | undefined;
  legalName?: string | undefined;
  shareLegalName?: boolean | undefined;
  matchScore: number;
  status: ApplicationStatus;
  interviewMeetingLink?: string | undefined;
  jobTitle?: string | undefined;
  company?: string | undefined;
  city?: string | undefined;
  workMode?: string | undefined;
  createdAt: string;
  updatedAt: string;
};

// ---------------------------------------------------------------------------
// Zod Schemas
// ---------------------------------------------------------------------------

const WORK_MODES: [WorkMode, ...WorkMode[]] = ["Remote", "Hybrid", "On-site"];
const EMPLOYMENT_TYPES: [Employment, ...Employment[]] = [
  "Full-time",
  "Part-time",
  "Internship",
  "Contract",
];
const EXPERIENCE_LEVELS: [ExperienceBand, ...ExperienceBand[]] = [
  "Fresher",
  "0-2 years",
  "2-5 years",
  "5+ years",
];
const JOB_STATUSES: [JobStatus, ...JobStatus[]] = ["draft", "published", "closed"];
const APPLICATION_STATUSES_ENUM: [ApplicationStatus, ...ApplicationStatus[]] = [
  "Applied",
  "Under Review",
  "Shortlisted",
  "Interview",
  "Offer",
  "Rejected",
];

export const createJobSchema = z.object({
  title: z.string().trim().min(2, "Job title is required").max(200),
  company: z.string().trim().min(1, "Company name is required").max(200),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(5000),
  workDetails: workDetailsSchema.optional(),
  location: z.string().trim().max(100).default(""),
  workMode: z.enum(WORK_MODES),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  experienceLevel: z.enum(EXPERIENCE_LEVELS),
  skills: z.array(z.string().trim().min(1)).min(1, "At least one skill is required").max(30),
  salaryRange: z.string().trim().max(100).optional(),
  accessibilityFeatures: z
    .array(
      z.object({
        key: z.string().min(1),
        // Legacy "verified" submissions are downgraded, never trusted.
        status: z.enum(["employer-provided", "not-specified"]).catch("employer-provided"),
      }),
    )
    .default([]),
  inclusionFeatures: z.array(z.string().trim()).default([]),
  applicationUrl: z.string().trim().max(500).optional(),
  status: z.enum(JOB_STATUSES).default("draft"),
});

export const updateJobSchema = createJobSchema.partial().extend({
  jobId: z.string().min(1),
});

export const applyToJobSchema = z.object({
  jobId: z.string().min(1),
  resumeName: z.string().trim().max(200).default(""),
  resumeText: z.string().trim().max(50000).default(""),
  coverLetter: z.string().trim().max(5000).default(""),
  accommodations: z.array(z.string().trim()).default([]),
  accommodationNote: z.string().trim().max(2000).default(""),
  shareAccommodations: z.boolean().default(false),
  preferredName: z.string().trim().max(120).optional(),
  shareDisplayName: z.boolean().optional(),
  pronouns: z.string().trim().max(60).optional(),
  sharePronouns: z.boolean().optional(),
  legalName: z.string().trim().max(120).optional(),
  shareLegalName: z.boolean().optional(),
  // Any client-supplied match score is ignored; the server computes it.
});

export const updateApplicationStatusSchema = z.object({
  applicationId: z.string().min(1),
  status: z.enum(APPLICATION_STATUSES_ENUM),
  interviewMeetingLink: z.string().url().optional().or(z.literal("")),
});

export const updateInterviewAccommodationsSchema = z.object({
  applicationId: z.string().min(1),
  confirmations: z
    .array(
      z.object({
        item: z.string().trim().min(1).max(200),
        status: z.enum(["pending", "confirmed", "cannot_provide"]),
        note: z.string().trim().max(500).optional(),
        alternative: z.string().trim().max(500).optional(),
      }),
    )
    .min(1)
    .max(30),
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type SqliteDatabase = import("better-sqlite3").Database;

async function getDatabase(): Promise<SqliteDatabase> {
  const { getDatabase: getDb } = await import("./auth.server");
  return getDb();
}

function uuid(): string {
  return `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function appUuid(): string {
  return `app-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function getSessionUser(explicitToken?: string): Promise<{
  id: string;
  email: string;
  fullName: string;
  role: AccountRole;
  isAdmin: boolean;
  companyName: string;
  employerStatus: EmployerStatus;
} | null> {
  const token = explicitToken || getSessionCookieToken();
  if (!token) return null;

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const sessionDoc = await mongo.collection("sessions").findOne({
        token,
        expiresAt: { $gt: new Date() },
      });
      if (!sessionDoc) return null;

      let userDoc = null;
      try {
        userDoc = await mongo
          .collection("users")
          .findOne({ _id: new ObjectId(sessionDoc["userId"] as string) });
      } catch {
        userDoc = await mongo.collection("users").findOne({ id: sessionDoc["userId"] });
      }
      if (!userDoc) return null;

      const activeRole = (sessionDoc["role"] || userDoc["role"]) as AccountRole;
      return {
        id: userDoc["_id"].toString(),
        email: String(userDoc["email"]),
        fullName: String(userDoc["fullName"] || userDoc["full_name"]),
        role: activeRole,
        isAdmin: isUserAdmin(userDoc),
        companyName: String(userDoc["companyName"] || userDoc["company_name"] || ""),
        employerStatus: normaliseEmployerStatus(
          userDoc["employerStatus"] ?? userDoc["employer_status"],
        ),
      };
    } catch {
      // fall through to SQLite
    }
  }

  // SQLite fallback
  const db = await getDatabase();
  type UserRow = {
    id: number;
    email: string;
    full_name: string;
    role: AccountRole;
    is_admin?: number;
    company_name?: string;
    employer_status?: string;
  };
  const row = db
    .prepare(
      `SELECT users.*, sessions.token
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token = ? AND sessions.expires_at > ?`,
    )
    .get(token, new Date().toISOString()) as UserRow | undefined;
  if (!row) return null;

  return {
    id: String(row.id),
    email: row.email,
    fullName: row.full_name,
    role: row.role,
    isAdmin: isUserAdmin(row as Record<string, unknown>),
    companyName: row.company_name || "",
    employerStatus: normaliseEmployerStatus(row.employer_status),
  };
}

function normaliseEmployerStatus(value: unknown): EmployerStatus {
  return value === "approved" || value === "rejected" ? value : "pending";
}

/**
 * Resolve accessibility features to the only statuses Nirbandha can honestly show.
 * Legacy "verified" values stored by earlier builds are downgraded on read.
 */
function normaliseAccessFeatures(value: unknown): AccessibilityFeatureEntry[] {
  return parseJsonArray(value)
    .map((raw) => raw as unknown as AccessibilityFeatureEntry)
    .filter((f) => f && typeof f.key === "string" && f.key.length > 0)
    .map((f) => ({
      key: f.key,
      status: f.status === "not-specified" ? "not-specified" : "employer-provided",
    }));
}

/** Apply the employer-only status rule to anything about to be stored. */
function employerReportedFeatures(
  features: { key: string; status: VerificationStatus | "verified" }[],
): AccessibilityFeatureEntry[] {
  return features.map((f) => ({
    key: f.key as AccessFeature,
    status: f.status === "not-specified" ? "not-specified" : "employer-provided",
  }));
}

/** Simple write-rate limiter keyed on userId. 10 writes per 5 minutes. */
async function checkWriteRateLimit(userId: string): Promise<boolean> {
  const key = `job_write:${userId}`;
  const windowMs = 5 * 60 * 1000;
  const LIMIT = 10;
  const now = Date.now();

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const cutoff = new Date(now - windowMs);
      await mongo.collection("ai_rate_limits").deleteMany({
        key: { $regex: /^job_write:/ },
        windowStart: { $lt: cutoff },
      });
      const rec = await mongo.collection("ai_rate_limits").findOne({ key });
      if (rec && (rec["count"] as number) >= LIMIT) return false;
      await mongo
        .collection("ai_rate_limits")
        .updateOne(
          { key },
          { $inc: { count: 1 }, $setOnInsert: { windowStart: new Date() } },
          { upsert: true },
        );
      return true;
    } catch {
      // fall through
    }
  }

  const db = await getDatabase();
  const cutoffIso = new Date(now - windowMs).toISOString();
  db.prepare("DELETE FROM ai_rate_limits WHERE key LIKE 'job_write:%' AND window_start < ?").run(
    cutoffIso,
  );
  const rec = db.prepare("SELECT count FROM ai_rate_limits WHERE key = ?").get(key) as
    { count: number } | undefined;
  if (rec && rec.count >= LIMIT) return false;
  db.prepare(
    `INSERT INTO ai_rate_limits (key, count, window_start)
     VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET count = count + 1`,
  ).run(key, rec ? "" : new Date().toISOString());
  return true;
}

// ---------------------------------------------------------------------------
// SQLite Table Init
// ---------------------------------------------------------------------------

let sqliteTablesCreated = false;

export async function ensureSqliteTables(): Promise<void> {
  if (sqliteTablesCreated) return;
  const db = await getDatabase();
  db.exec(`
    CREATE TABLE IF NOT EXISTS employer_jobs (
      id TEXT PRIMARY KEY,
      employer_id TEXT NOT NULL,
      title TEXT NOT NULL,
      company TEXT NOT NULL,
      description TEXT NOT NULL,
      work_details TEXT NOT NULL DEFAULT '{}',
      location TEXT NOT NULL DEFAULT '',
      work_mode TEXT NOT NULL DEFAULT 'Remote',
      employment_type TEXT NOT NULL DEFAULT 'Full-time',
      experience_level TEXT NOT NULL DEFAULT 'Fresher',
      skills TEXT NOT NULL DEFAULT '[]',
      salary_range TEXT,
      accessibility_features TEXT NOT NULL DEFAULT '[]',
      inclusion_features TEXT NOT NULL DEFAULT '[]',
      application_url TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS job_applications (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      candidate_id TEXT NOT NULL,
      candidate_name TEXT NOT NULL DEFAULT '',
      candidate_email TEXT NOT NULL DEFAULT '',
      resume_name TEXT NOT NULL DEFAULT '',
      resume_text TEXT NOT NULL DEFAULT '',
      cover_letter TEXT NOT NULL DEFAULT '',
      accommodations TEXT NOT NULL DEFAULT '[]',
      accommodation_note TEXT NOT NULL DEFAULT '',
      share_accommodations INTEGER NOT NULL DEFAULT 0,
      match_score INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Applied',
      interview_meeting_link TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);
  // Add this field to databases created by earlier project versions.
  try {
    db.exec("ALTER TABLE job_applications ADD COLUMN accommodation_note TEXT NOT NULL DEFAULT ''");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE job_applications ADD COLUMN pronouns TEXT NOT NULL DEFAULT ''");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE job_applications ADD COLUMN share_pronouns INTEGER NOT NULL DEFAULT 0");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE job_applications ADD COLUMN legal_name TEXT NOT NULL DEFAULT ''");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE job_applications ADD COLUMN share_legal_name INTEGER NOT NULL DEFAULT 0");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec(
      "ALTER TABLE job_applications ADD COLUMN accommodation_confirmations TEXT NOT NULL DEFAULT '[]'",
    );
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE employer_jobs ADD COLUMN application_url TEXT NOT NULL DEFAULT ''");
  } catch {
    // The column is already present on new or upgraded databases.
  }
  try {
    db.exec("ALTER TABLE employer_jobs ADD COLUMN work_details TEXT NOT NULL DEFAULT '{}'");
  } catch (error) {
    const columns = db.prepare("PRAGMA table_info(employer_jobs)").all() as { name: string }[];
    if (!columns.some(({ name }) => name === "work_details")) throw error;
  }
  sqliteTablesCreated = true;
}

// ---------------------------------------------------------------------------
// Helpers: Convert between DB doc and typed result
// ---------------------------------------------------------------------------

function docToEmployerJob(doc: Record<string, unknown>): EmployerJob {
  let details = doc["workDetails"] ?? doc["work_details"];
  if (typeof details === "string") {
    try {
      details = JSON.parse(details);
    } catch {
      details = undefined;
    }
  }
  const workDetails = workDetailsSchema.safeParse(details);
  return {
    id: String(doc["id"] || doc["_id"]),
    employerId: String(doc["employerId"] || doc["employer_id"]),
    title: String(doc["title"]),
    company: String(doc["company"]),
    description: String(doc["description"]),
    workDetails: workDetails.data,
    location: String(doc["location"] || ""),
    workMode: (doc["workMode"] || doc["work_mode"] || "Remote") as WorkMode,
    employmentType: (doc["employmentType"] || doc["employment_type"] || "Full-time") as Employment,
    experienceLevel: (doc["experienceLevel"] ||
      doc["experience_level"] ||
      "Fresher") as ExperienceBand,
    skills: parseJsonArray(doc["skills"]),
    salaryRange:
      doc["salaryRange"] != null
        ? String(doc["salaryRange"])
        : doc["salary_range"] != null
          ? String(doc["salary_range"])
          : undefined,
    accessibilityFeatures: normaliseAccessFeatures(
      doc["accessibilityFeatures"] || doc["accessibility_features"],
    ),
    inclusionFeatures: parseJsonArray(
      doc["inclusionFeatures"] || doc["inclusion_features"],
    ) as unknown as InclusionFeature[],
    applicationUrl: String(doc["applicationUrl"] || doc["application_url"] || ""),
    status: (doc["status"] || "draft") as JobStatus,
    createdAt: String(doc["createdAt"] || doc["created_at"]),
    updatedAt: String(doc["updatedAt"] || doc["updated_at"]),
  };
}

function parseAccommodationConfirmations(raw: unknown): InterviewAccommodationConfirmation[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: InterviewAccommodationConfirmation[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const item = String(obj["item"] ?? "").trim();
    const rawStatus = String(obj["status"] ?? "pending");
    const status: AccommodationConfirmationStatus =
      rawStatus === "confirmed" || rawStatus === "cannot_provide" ? rawStatus : "pending";
    if (!item) continue;
    out.push({
      item,
      status,
      ...(obj["note"] ? { note: String(obj["note"]) } : {}),
      ...(obj["alternative"] ? { alternative: String(obj["alternative"]) } : {}),
      ...(obj["updatedAt"] ? { updatedAt: String(obj["updatedAt"]) } : {}),
    });
  }
  return out;
}

function docToApplication(doc: Record<string, unknown>): StoredApplication {
  const shareAccommodations = Boolean(doc["shareAccommodations"] || doc["share_accommodations"]);
  return {
    id: String(doc["id"] || doc["_id"]),
    jobId: String(doc["jobId"] || doc["job_id"]),
    candidateId: String(doc["candidateId"] || doc["candidate_id"]),
    candidateName: String(doc["candidateName"] || doc["candidate_name"] || ""),
    candidateEmail: String(doc["candidateEmail"] || doc["candidate_email"] || ""),
    resumeName: String(doc["resumeName"] || doc["resume_name"] || ""),
    resumeText: String(doc["resumeText"] || doc["resume_text"] || ""),
    coverLetter: String(doc["coverLetter"] || doc["cover_letter"] || ""),
    accommodations: parseJsonArray(doc["accommodations"]),
    accommodationNote: String(doc["accommodationNote"] || doc["accommodation_note"] || ""),
    shareAccommodations,
    accommodationConfirmations: shareAccommodations
      ? parseAccommodationConfirmations(
          doc["accommodationConfirmations"] ?? doc["accommodation_confirmations"],
        )
      : [],
    pronouns: String(doc["pronouns"] || ""),
    sharePronouns: Boolean(doc["sharePronouns"] || doc["share_pronouns"]),
    legalName: String(doc["legalName"] || doc["legal_name"] || ""),
    shareLegalName: Boolean(doc["shareLegalName"] || doc["share_legal_name"]),
    matchScore: Number(doc["matchScore"] || doc["match_score"] || 0),
    status: (doc["status"] || "Applied") as ApplicationStatus,
    interviewMeetingLink:
      doc["interviewMeetingLink"] != null
        ? String(doc["interviewMeetingLink"])
        : doc["interview_meeting_link"] != null
          ? String(doc["interview_meeting_link"])
          : undefined,
    jobTitle:
      doc["jobTitle"] != null
        ? String(doc["jobTitle"])
        : doc["job_title"] != null
          ? String(doc["job_title"])
          : undefined,
    company:
      doc["company"] != null
        ? String(doc["company"])
        : doc["job_company"] != null
          ? String(doc["job_company"])
          : undefined,
    city:
      doc["city"] != null
        ? String(doc["city"])
        : doc["job_location"] != null
          ? String(doc["job_location"])
          : undefined,
    workMode:
      doc["workMode"] != null
        ? String(doc["workMode"])
        : doc["job_work_mode"] != null
          ? String(doc["job_work_mode"])
          : undefined,
    createdAt: String(doc["createdAt"] || doc["created_at"]),
    updatedAt: String(doc["updatedAt"] || doc["updated_at"]),
  };
}

function parseJsonArray(val: unknown): string[] {
  if (Array.isArray(val)) return val;
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Strip private candidate data before returning applications to employers.
 * NEVER expose: accessibilityPreferences, pronouns, gender, legalName.
 * Only show accommodations if the candidate toggled shareAccommodations on.
 */
function sanitizeApplicationForEmployer(app: StoredApplication): StoredApplication {
  return {
    ...app,
    // Never include raw resume text to employer — just the filename
    resumeText: "",
    // Only show accommodations, pronouns, and legal name if explicitly shared
    accommodations: app.shareAccommodations ? app.accommodations : [],
    accommodationNote: app.shareAccommodations ? app.accommodationNote : "",
    accommodationConfirmations: app.shareAccommodations
      ? (app.accommodationConfirmations ?? [])
      : [],
    pronouns: app.sharePronouns ? app.pronouns : "",
    legalName: app.shareLegalName ? app.legalName : "",
  };
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/**
 * Jobs may only be written by an approved employer (admins bypass the review).
 * The same gate covers creating, editing and publishing so a pending or
 * rejected company cannot collect applications through any path.
 */
function employerWriteBlock(user: {
  role: AccountRole | string;
  isAdmin: boolean;
  employerStatus?: EmployerStatus;
}): string | null {
  if (user.role !== "employer" || user.isAdmin) return null;
  if (user.employerStatus === "approved") return null;
  if (user.employerStatus === "rejected") {
    return "Your employer account was not approved. Nirbandha support must review the company before you can create, edit or publish jobs.";
  }
  return "Your employer account is awaiting company verification. A Nirbandha administrator must approve the company before you can create, edit or publish jobs.";
}

export async function createJobHandler(
  data: z.infer<typeof createJobSchema>,
  explicitToken?: string,
): Promise<{ ok: true; job: EmployerJob } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in to post a job." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can post jobs." };
  }
  const blockedFromPosting = employerWriteBlock(user);
  if (blockedFromPosting) return { ok: false, error: blockedFromPosting };

  const allowed = await checkWriteRateLimit(user.id);
  if (!allowed) {
    return {
      ok: false,
      error: "Rate limit reached: Too many job posts. Please wait a few minutes.",
    };
  }

  const boundCompany = user.isAdmin ? data.company.trim() : user.companyName?.trim();
  if (!boundCompany) {
    return { ok: false, error: "Your employer account has no verified company name." };
  }

  const id = uuid();
  const now = new Date().toISOString();
  const job: EmployerJob = {
    id,
    employerId: user.id,
    title: data.title,
    company: boundCompany,
    description: data.description,
    ...(data.workDetails ? { workDetails: data.workDetails } : {}),
    location: data.workMode === "Remote" ? "Remote (India)" : data.location,
    workMode: data.workMode,
    employmentType: data.employmentType,
    experienceLevel: data.experienceLevel,
    skills: data.skills,
    salaryRange: data.salaryRange || undefined,
    accessibilityFeatures: employerReportedFeatures(data.accessibilityFeatures),
    inclusionFeatures: data.inclusionFeatures as InclusionFeature[],
    applicationUrl: data.applicationUrl || "",
    status: data.status || "draft",
    createdAt: now,
    updatedAt: now,
  };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      await mongo.collection("employer_jobs").insertOne({ ...job });
      return { ok: true, job };
    } catch (err) {
      console.warn("MongoDB createJob error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  db.prepare(
    `INSERT INTO employer_jobs
     (id, employer_id, title, company, description, location, work_mode, employment_type,
      experience_level, skills, salary_range, accessibility_features, inclusion_features,
      status, created_at, updated_at, work_details, application_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    job.id,
    job.employerId,
    job.title,
    job.company,
    job.description,
    job.location,
    job.workMode,
    job.employmentType,
    job.experienceLevel,
    JSON.stringify(job.skills),
    job.salaryRange || null,
    JSON.stringify(job.accessibilityFeatures),
    JSON.stringify(job.inclusionFeatures),
    job.status,
    job.createdAt,
    job.updatedAt,
    JSON.stringify(job.workDetails ?? {}),
    job.applicationUrl ?? "",
  );

  return { ok: true, job };
}

export async function updateJobHandler(
  data: z.infer<typeof updateJobSchema>,
  explicitToken?: string,
): Promise<{ ok: true; job: EmployerJob } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can edit jobs." };
  }
  const blockedFromEditing = employerWriteBlock(user);
  if (blockedFromEditing) return { ok: false, error: blockedFromEditing };

  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const existing = await mongo.collection("employer_jobs").findOne({ id: data.jobId });
      if (!existing) return { ok: false, error: "Job not found." };
      if (String(existing["employerId"]) !== user.id && !user.isAdmin) {
        return { ok: false, error: "You can only edit your own jobs." };
      }

      const updateFields: Record<string, unknown> = { updatedAt: now };
      if (data.title !== undefined) updateFields["title"] = data.title;
      if (data.company !== undefined) {
        updateFields["company"] = user.isAdmin
          ? data.company.trim()
          : user.companyName?.trim() || String(existing["company"]);
      }
      if (data.description !== undefined) updateFields["description"] = data.description;
      if (data.workDetails !== undefined) updateFields["workDetails"] = data.workDetails;
      if (data.location !== undefined) updateFields["location"] = data.location;
      if (data.workMode !== undefined) {
        updateFields["workMode"] = data.workMode;
        if (data.workMode === "Remote") updateFields["location"] = "Remote (India)";
      }
      if (data.employmentType !== undefined) updateFields["employmentType"] = data.employmentType;
      if (data.experienceLevel !== undefined)
        updateFields["experienceLevel"] = data.experienceLevel;
      if (data.skills !== undefined) updateFields["skills"] = data.skills;
      if (data.salaryRange !== undefined) updateFields["salaryRange"] = data.salaryRange;
      if (data.accessibilityFeatures !== undefined)
        updateFields["accessibilityFeatures"] = employerReportedFeatures(
          data.accessibilityFeatures,
        );
      if (data.inclusionFeatures !== undefined)
        updateFields["inclusionFeatures"] = data.inclusionFeatures;
      if (data.applicationUrl !== undefined) updateFields["applicationUrl"] = data.applicationUrl;
      if (data.status !== undefined) updateFields["status"] = data.status;

      await mongo.collection("employer_jobs").updateOne({ id: data.jobId }, { $set: updateFields });
      const updated = await mongo.collection("employer_jobs").findOne({ id: data.jobId });
      return { ok: true, job: docToEmployerJob(updated as Record<string, unknown>) };
    } catch (err) {
      console.warn("MongoDB updateJob error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  const existing = db.prepare("SELECT * FROM employer_jobs WHERE id = ?").get(data.jobId) as
    Record<string, unknown> | undefined;
  if (!existing) return { ok: false, error: "Job not found." };
  if (String(existing["employer_id"]) !== user.id && !user.isAdmin) {
    return { ok: false, error: "You can only edit your own jobs." };
  }

  const fields: string[] = ["updated_at = ?"];
  const values: unknown[] = [now];

  if (data.title !== undefined) {
    fields.push("title = ?");
    values.push(data.title);
  }
  if (data.company !== undefined) {
    fields.push("company = ?");
    values.push(
      user.isAdmin ? data.company.trim() : user.companyName?.trim() || String(existing["company"]),
    );
  }
  if (data.description !== undefined) {
    fields.push("description = ?");
    values.push(data.description);
  }
  if (data.location !== undefined) {
    fields.push("location = ?");
    values.push(data.location);
  }
  if (data.workMode !== undefined) {
    fields.push("work_mode = ?");
    values.push(data.workMode);
    if (data.workMode === "Remote") {
      fields.push("location = ?");
      values.push("Remote (India)");
    }
  }
  if (data.employmentType !== undefined) {
    fields.push("employment_type = ?");
    values.push(data.employmentType);
  }
  if (data.experienceLevel !== undefined) {
    fields.push("experience_level = ?");
    values.push(data.experienceLevel);
  }
  if (data.skills !== undefined) {
    fields.push("skills = ?");
    values.push(JSON.stringify(data.skills));
  }
  if (data.salaryRange !== undefined) {
    fields.push("salary_range = ?");
    values.push(data.salaryRange);
  }
  if (data.accessibilityFeatures !== undefined) {
    fields.push("accessibility_features = ?");
    values.push(JSON.stringify(employerReportedFeatures(data.accessibilityFeatures)));
  }
  if (data.inclusionFeatures !== undefined) {
    fields.push("inclusion_features = ?");
    values.push(JSON.stringify(data.inclusionFeatures));
  }
  if (data.status !== undefined) {
    fields.push("status = ?");
    values.push(data.status);
  }
  if (data.workDetails !== undefined) {
    fields.push("work_details = ?");
    values.push(JSON.stringify(data.workDetails));
  }
  if (data.applicationUrl !== undefined) {
    fields.push("application_url = ?");
    values.push(data.applicationUrl);
  }

  values.push(data.jobId);
  db.prepare(`UPDATE employer_jobs SET ${fields.join(", ")} WHERE id = ?`).run(...values);
  const updated = db.prepare("SELECT * FROM employer_jobs WHERE id = ?").get(data.jobId) as Record<
    string,
    unknown
  >;
  return { ok: true, job: docToEmployerJob(updated) };
}

export async function publishJobHandler(
  data: {
    jobId: string;
  },
  explicitToken?: string,
): Promise<{ ok: true; job: EmployerJob } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  // Jobs must not collect resumes and accommodation requests until an Nirbandha
  // administrator has checked that the company is a real employer.
  const blockedFromPublishing = employerWriteBlock(user);
  if (blockedFromPublishing) return { ok: false, error: blockedFromPublishing };
  return updateJobHandler({ jobId: data.jobId, status: "published" }, explicitToken);
}

// ---------------------------------------------------------------------------
// Employer account verification (admin only)
// ---------------------------------------------------------------------------

export type EmployerAccountSummary = {
  id: string;
  fullName: string;
  email: string;
  companyName: string;
  employerStatus: EmployerStatus;
  createdAt: string;
};

export async function listEmployerAccountsHandler(
  explicitToken?: string,
): Promise<{ ok: true; employers: EmployerAccountSummary[] } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (!user.isAdmin) return { ok: false, error: "Administrator access required." };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("users")
        .find({ role: "employer" })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();
      return {
        ok: true,
        employers: docs.map((d) => ({
          id: d["_id"].toString(),
          fullName: String(d["fullName"] || d["full_name"] || ""),
          email: String(d["email"] || ""),
          companyName: String(d["companyName"] || d["company_name"] || ""),
          employerStatus: normaliseEmployerStatus(d["employerStatus"] ?? d["employer_status"]),
          createdAt: String(d["createdAt"] || d["created_at"] || ""),
        })),
      };
    } catch (err) {
      console.warn("MongoDB listEmployerAccounts error:", err);
    }
  }

  const db = await getDatabase();
  const rows = db
    .prepare("SELECT * FROM users WHERE role = 'employer' ORDER BY id DESC LIMIT 200")
    .all() as Record<string, unknown>[];
  return {
    ok: true,
    employers: rows.map((r) => ({
      id: String(r["id"]),
      fullName: String(r["full_name"] || ""),
      email: String(r["email"] || ""),
      companyName: String(r["company_name"] || ""),
      employerStatus: normaliseEmployerStatus(r["employer_status"]),
      createdAt: String(r["created_at"] || ""),
    })),
  };
}

export async function setEmployerStatusHandler(
  data: { employerId: string; status: EmployerStatus },
  explicitToken?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (!user.isAdmin) return { ok: false, error: "Administrator access required." };
  const status = normaliseEmployerStatus(data.status);
  if (data.status !== status) return { ok: false, error: "Unknown employer status." };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      let filter: Record<string, unknown> = { id: data.employerId };
      try {
        filter = { _id: new ObjectId(data.employerId) };
      } catch {
        // fall back to string id
      }
      const result = await mongo.collection("users").updateOne(filter, {
        $set: { employerStatus: status, employer_status: status },
      });
      if (result.matchedCount === 0) return { ok: false, error: "Employer not found." };
      return { ok: true };
    } catch (err) {
      console.warn("MongoDB setEmployerStatus error:", err);
    }
  }

  const db = await getDatabase();
  const result = db
    .prepare("UPDATE users SET employer_status = ? WHERE id = ? AND role = 'employer'")
    .run(status, data.employerId);
  if (result.changes === 0) return { ok: false, error: "Employer not found." };
  return { ok: true };
}

export async function closeJobHandler(
  data: {
    jobId: string;
  },
  explicitToken?: string,
): Promise<{ ok: true; job: EmployerJob } | { ok: false; error: string }> {
  return updateJobHandler({ jobId: data.jobId, status: "closed" }, explicitToken);
}

export async function listMyJobsHandler(explicitToken?: string): Promise<{
  ok: true;
  jobs: EmployerJob[];
}> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: true, jobs: [] };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("employer_jobs")
        .find({ employerId: user.id })
        .sort({ updatedAt: -1 })
        .toArray();
      return { ok: true, jobs: docs.map((d) => docToEmployerJob(d as Record<string, unknown>)) };
    } catch (err) {
      console.warn("MongoDB listMyJobs error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  const rows = db
    .prepare("SELECT * FROM employer_jobs WHERE employer_id = ? ORDER BY updated_at DESC")
    .all(user.id) as Record<string, unknown>[];
  return { ok: true, jobs: rows.map(docToEmployerJob) };
}

/**
 * Attach candidate-facing evidence to employer listings: employer answers to
 * accessibility questions, candidate confirmations from people who actually
 * applied, and the last application-page scan. Missing tables simply mean no
 * evidence yet; they never break a listing.
 */
async function decoratePublicJobs(jobs: EmployerJob[]): Promise<EmployerJob[]> {
  if (!jobs.length) return jobs;
  const jobIds = jobs.map((job) => job.id);
  const companies = Array.from(new Set(jobs.map((job) => job.company)));
  const answersByJob = new Map<string, AccessAnswer[]>();
  const auditsByJob = new Map<
    string,
    { checkedAt: string; url: string; failures: number; critical: number; incomplete: boolean }
  >();
  const confirmationsByCompany = new Map<string, { count: number; last: string }>();
  const votesByJob = new Map<string, { confirms: number; disputes: number }>();

  const addVote = (row: Record<string, unknown>) => {
    const jobId = String(row["jobId"] ?? row["job_id"] ?? "");
    if (!jobId) return;
    const current = votesByJob.get(jobId) ?? { confirms: 0, disputes: 0 };
    if (row["vote"] === "confirm") current.confirms += 1;
    else if (row["vote"] === "dispute") current.disputes += 1;
    votesByJob.set(jobId, current);
  };

  const addAnswer = (row: Record<string, unknown>) => {
    const jobId = String(row["jobId"] ?? row["job_id"] ?? "");
    if (!jobId) return;
    const list = answersByJob.get(jobId) ?? [];
    list.push({
      key: String(row["need"]) as AccessAnswer["key"],
      status: row["status"] === "not_met" ? "not_met" : "met",
      source: String(row["source"] ?? ""),
      answeredAt: String(row["answeredAt"] ?? row["answered_at"] ?? ""),
    });
    answersByJob.set(jobId, list);
  };
  const addAudit = (row: Record<string, unknown>) => {
    const jobId = String(row["jobId"] ?? row["job_id"] ?? "");
    if (!jobId) return;
    auditsByJob.set(jobId, {
      checkedAt: String(row["checkedAt"] ?? row["checked_at"] ?? ""),
      url: String(row["url"] ?? ""),
      failures: Number(row["failures"] ?? 0),
      critical: Number(row["critical"] ?? 0),
      incomplete: Boolean(row["incomplete"]),
    });
  };
  const addConfirmation = (company: string, createdAt: string) => {
    if (!company) return;
    const current = confirmationsByCompany.get(company) ?? { count: 0, last: "" };
    confirmationsByCompany.set(company, {
      count: current.count + 1,
      last: createdAt > current.last ? createdAt : current.last,
    });
  };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const [answers, audits, feedback, votes] = await Promise.all([
        mongo
          .collection("job_access_answers")
          .find({ jobId: { $in: jobIds } })
          .toArray(),
        mongo
          .collection("job_access_audits")
          .find({ jobId: { $in: jobIds } })
          .toArray(),
        mongo
          .collection("job_access_answer_votes")
          .find({ jobId: { $in: jobIds } })
          .toArray(),
        mongo
          .collection("accessibility_feedback")
          .find({ company: { $in: companies } })
          .project({ company: 1, createdAt: 1, ratings: 1 })
          .toArray(),
      ]);
      answers.forEach((row) => addAnswer(row as Record<string, unknown>));
      audits.forEach((row) => addAudit(row as Record<string, unknown>));
      feedback.forEach((row) => {
        if (isPositiveFeedbackRatings(row["ratings"])) {
          addConfirmation(String(row["company"] ?? ""), String(row["createdAt"] ?? ""));
        }
      });
      votes.forEach((row) => addVote(row as Record<string, unknown>));
    } catch {
      // Evidence is additive; a storage hiccup must not hide the listing.
    }
  } else {
    const db = await getDatabase();
    const placeholders = jobIds.map(() => "?").join(", ");
    const companyPlaceholders = companies.map(() => "?").join(", ");
    const safely = (sql: string, params: unknown[]) => {
      try {
        return db.prepare(sql).all(...params) as Record<string, unknown>[];
      } catch {
        return [];
      }
    };
    safely(`SELECT * FROM job_access_answers WHERE job_id IN (${placeholders})`, jobIds).forEach(
      addAnswer,
    );
    safely(`SELECT * FROM job_access_audits WHERE job_id IN (${placeholders})`, jobIds).forEach(
      addAudit,
    );
    safely(
      `SELECT company, created_at, ratings FROM accessibility_feedback WHERE company IN (${companyPlaceholders})`,
      companies,
    ).forEach((row) => {
      if (isPositiveFeedbackRatings(row["ratings"])) {
        addConfirmation(String(row["company"] ?? ""), String(row["created_at"] ?? ""));
      }
    });
    safely(
      `SELECT job_id, vote FROM job_access_answer_votes WHERE job_id IN (${placeholders})`,
      jobIds,
    ).forEach(addVote);
  }

  return jobs.map((job) => {
    const answers = answersByJob.get(job.id);
    const audit = auditsByJob.get(job.id);
    const confirmation = confirmationsByCompany.get(job.company);
    const votes = votesByJob.get(job.id);
    const decorated: EmployerJob = {
      ...job,
      ...(answers && answers.length ? { accessAnswers: answers } : {}),
      ...(audit ? { audit } : {}),
      candidateConfirmations: confirmation?.count ?? 0,
      ...(confirmation?.last ? { lastCandidateConfirmation: confirmation.last } : {}),
      answerConfirmations: votes?.confirms ?? 0,
      answerDisputes: votes?.disputes ?? 0,
    };
    decorated.accessCommitment = CORE_NEEDS.every(
      (need) =>
        decorated.accessibilityFeatures.some(
          (feature) => feature.key === need && feature.status !== "not-specified",
        ) || answers?.some((answer) => answer.key === need && answer.status === "met") === true,
    );
    return decorated;
  });
}

export async function listPublicJobsHandler(): Promise<{
  ok: true;
  jobs: EmployerJob[];
}> {
  // Demo employers are only inserted when there is no employer data at all.
  const { ensureDemoEmployersSeeded } = await import("./demo-seed.server");
  await ensureDemoEmployersSeeded();
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("employer_jobs")
        .find({ status: "published" })
        .sort({ createdAt: -1 })
        .limit(200)
        .toArray();
      const approved = await approvedEmployerIdsForMongo(mongo);
      const jobs = docs
        .filter((d) => approved.has(String(d["employerId"])))
        .map((d) => docToEmployerJob(d as Record<string, unknown>));
      return { ok: true, jobs: await decoratePublicJobs(jobs) };
    } catch (err) {
      console.warn("MongoDB listPublicJobs error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  const rows = db
    .prepare(
      `SELECT j.* FROM employer_jobs j
       JOIN users u ON CAST(u.id AS TEXT) = j.employer_id
       WHERE j.status = 'published' AND u.employer_status = 'approved'
       ORDER BY j.created_at DESC LIMIT 200`,
    )
    .all() as Record<string, unknown>[];
  return { ok: true, jobs: await decoratePublicJobs(rows.map(docToEmployerJob)) };
}

export async function getPublicJobHandler(jobId: string): Promise<{
  ok: boolean;
  job: Job | null;
}> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("employer_jobs").findOne({
        id: jobId,
        status: "published",
      });
      if (doc) {
        const approved = await approvedEmployerIdsForMongo(mongo);
        if (!approved.has(String(doc["employerId"]))) return { ok: false, job: null };
        const [decorated] = await decoratePublicJobs([
          docToEmployerJob(doc as Record<string, unknown>),
        ]);
        return { ok: true, job: decorated ? employerJobToJob(decorated) : null };
      }
      return { ok: false, job: null };
    } catch (err) {
      console.warn("MongoDB getPublicJob error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  const row = db
    .prepare(
      `SELECT j.* FROM employer_jobs j
       JOIN users u ON CAST(u.id AS TEXT) = j.employer_id
       WHERE j.id = ? AND j.status = 'published' AND u.employer_status = 'approved'`,
    )
    .get(jobId) as Record<string, unknown> | undefined;
  if (!row) return { ok: false, job: null };
  const [decorated] = await decoratePublicJobs([docToEmployerJob(row)]);
  return { ok: true, job: decorated ? employerJobToJob(decorated) : null };
}

/**
 * Ids of employer accounts an administrator has approved. Only approved
 * companies may keep jobs live, so an account that is pending or rejected
 * stops appearing in public listings and direct listing links.
 */
async function approvedEmployerIdsForMongo(
  mongo: Awaited<ReturnType<typeof getMongoDb>>,
): Promise<Set<string>> {
  const docs = await mongo
    .collection("users")
    .find({ $or: [{ employer_status: "approved" }, { employerStatus: "approved" }] })
    .project({ _id: 1, id: 1 })
    .limit(5000)
    .toArray();
  const ids = new Set<string>();
  for (const doc of docs) {
    ids.add(String(doc["_id"]));
    const legacyId = (doc as Record<string, unknown>)["id"];
    if (legacyId != null) ids.add(String(legacyId));
  }
  return ids;
}

/** Read the signed-in candidate's saved profile, regardless of storage backend. */
async function loadStoredProfile(email: string): Promise<Record<string, unknown> | null> {
  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const doc = await mongo.collection("profiles").findOne({ email });
      if (doc) return doc as Record<string, unknown>;
    } catch {
      // fall through to SQLite
    }
  }
  const db = await getDatabase();
  const row = db.prepare("SELECT profile_data FROM profiles WHERE email = ?").get(email) as
    { profile_data: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.profile_data) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function profileFromRecord(record: Record<string, unknown> | null): Profile {
  const p = (record ?? {}) as Partial<Profile>;
  return {
    name: p.name ?? "",
    displayName: p.displayName ?? "",
    pronouns: p.pronouns ?? "",
    legalName: p.legalName ?? "",
    headline: p.headline ?? "",
    email: p.email ?? "",
    skills: Array.isArray(p.skills) ? p.skills : [],
    education: p.education ?? "",
    experience: p.experience ?? "",
    experienceBand: p.experienceBand ?? "",
    careerInterests: p.careerInterests ?? "",
    certifications: p.certifications ?? "",
    preferredLocation: p.preferredLocation ?? "",
    workPreference: p.workPreference ?? "",
    resumeName: p.resumeName ?? "",
    resumeText: p.resumeText ?? "",
    accessibilityPreferences: Array.isArray(p.accessibilityPreferences)
      ? p.accessibilityPreferences
      : [],
    shareAccessibilityWithEmployers: false,
    sharePronouns: false,
    shareAccommodationsByDefault: false,
    shareOtherPersonal: false,
    shareDisplayName: false,
    shareLegalName: false,
  } as Profile;
}

/**
 * The match score shown to employers is computed here from the job listing and
 * the candidate's stored profile. It is never accepted from the browser.
 */
async function computeServerMatchScore(
  email: string,
  jobDoc: Record<string, unknown>,
  submittedResumeText = "",
): Promise<number> {
  const stored = await loadStoredProfile(email);
  const job = employerJobToJob(docToEmployerJob(jobDoc));
  const profile = profileFromRecord(stored);
  // The resume submitted with this application is evidence for skill matching
  // even if the candidate has not saved that text to their profile yet.
  profile.resumeText = [profile.resumeText, submittedResumeText].filter(Boolean).join("\n");
  return scoreJob(profile, job).total;
}

export async function applyToJobHandler(
  data: z.input<typeof applyToJobSchema>,
  explicitToken?: string,
): Promise<{ ok: true; application: StoredApplication } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in to apply." };
  if (user.role !== "candidate" && !user.isAdmin) {
    return { ok: false, error: "Only candidate accounts can apply to jobs." };
  }

  const parsed = applyToJobSchema.parse(data);
  const id = appUuid();
  const now = new Date().toISOString();
  const candidateDisplayName =
    parsed.shareDisplayName && parsed.preferredName?.trim()
      ? parsed.preferredName.trim()
      : user.fullName;

  const sharePronouns = Boolean(parsed.sharePronouns);
  const shareLegalName = Boolean(parsed.shareLegalName);
  const sharedPronouns = sharePronouns && parsed.pronouns?.trim() ? parsed.pronouns.trim() : "";
  const sharedLegalName = shareLegalName && parsed.legalName?.trim() ? parsed.legalName.trim() : "";

  const app: StoredApplication = {
    id,
    jobId: parsed.jobId,
    candidateId: user.id,
    candidateName: candidateDisplayName,
    candidateEmail: user.email,
    resumeName: parsed.resumeName,
    resumeText: parsed.resumeText,
    coverLetter: parsed.coverLetter,
    accommodations: parsed.accommodations,
    accommodationNote: parsed.accommodationNote,
    shareAccommodations: parsed.shareAccommodations,
    pronouns: sharedPronouns,
    sharePronouns,
    legalName: sharedLegalName,
    shareLegalName,
    matchScore: 0,
    status: "Applied",
    createdAt: now,
    updatedAt: now,
  };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      // Check for duplicate application
      const existing = await mongo.collection("job_applications").findOne({
        jobId: parsed.jobId,
        candidateId: user.id,
      });
      if (existing) {
        return { ok: false, error: "You have already applied to this job." };
      }

      // Applications must be attached to an active employer listing.
      const jobDoc = await mongo.collection("employer_jobs").findOne({
        id: parsed.jobId,
        status: "published",
      });
      if (!jobDoc) {
        return { ok: false, error: "This job is no longer open for applications." };
      }

      app.matchScore = await computeServerMatchScore(
        user.email,
        jobDoc as Record<string, unknown>,
        parsed.resumeText,
      );
      await mongo.collection("job_applications").insertOne({ ...app });

      // Send email notification to employer
      if (jobDoc) {
        void sendApplicationNotification(jobDoc as Record<string, unknown>, app);
      }

      return { ok: true, application: app };
    } catch (err) {
      console.warn("MongoDB applyToJob error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();

  const jobRow = db
    .prepare("SELECT * FROM employer_jobs WHERE id = ? AND status = 'published'")
    .get(parsed.jobId) as Record<string, unknown> | undefined;
  if (!jobRow) {
    return { ok: false, error: "This job is no longer open for applications." };
  }

  app.matchScore = await computeServerMatchScore(user.email, jobRow, parsed.resumeText);

  // Check duplicate
  const existing = db
    .prepare("SELECT id FROM job_applications WHERE job_id = ? AND candidate_id = ?")
    .get(parsed.jobId, user.id);
  if (existing) {
    return { ok: false, error: "You have already applied to this job." };
  }

  db.prepare(
    `INSERT INTO job_applications
     (id, job_id, candidate_id, candidate_name, candidate_email, resume_name, resume_text,
      cover_letter, accommodations, accommodation_note, share_accommodations, pronouns, share_pronouns, legal_name, share_legal_name, match_score, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    app.id,
    app.jobId,
    app.candidateId,
    app.candidateName,
    app.candidateEmail,
    app.resumeName,
    app.resumeText,
    app.coverLetter,
    JSON.stringify(app.accommodations),
    app.accommodationNote ?? "",
    app.shareAccommodations ? 1 : 0,
    app.pronouns ?? "",
    app.sharePronouns ? 1 : 0,
    app.legalName ?? "",
    app.shareLegalName ? 1 : 0,
    app.matchScore,
    app.status,
    app.createdAt,
    app.updatedAt,
  );

  void sendApplicationNotification(jobRow, app);

  return { ok: true, application: app };
}

export async function listApplicationsForEmployerHandler(
  data?: {
    jobId?: string | undefined;
  },
  explicitToken?: string,
): Promise<{ ok: true; applications: StoredApplication[] } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can view applications." };
  }

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      // First get this employer's job IDs
      const jobFilter: Record<string, unknown> = { employerId: user.id };
      if (data?.jobId) jobFilter["id"] = data.jobId;
      const myJobs = await mongo.collection("employer_jobs").find(jobFilter).toArray();
      const myJobIds = myJobs.map((j) => String(j["id"]));

      if (myJobIds.length === 0) return { ok: true, applications: [] };

      const appFilter: Record<string, unknown> = { jobId: { $in: myJobIds } };
      const docs = await mongo
        .collection("job_applications")
        .find(appFilter)
        .sort({ createdAt: -1 })
        .toArray();

      return {
        ok: true,
        applications: docs.map((d) =>
          sanitizeApplicationForEmployer(docToApplication(d as Record<string, unknown>)),
        ),
      };
    } catch (err) {
      console.warn("MongoDB listApplicationsForEmployer error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();

  let query =
    "SELECT a.* FROM job_applications a JOIN employer_jobs j ON a.job_id = j.id WHERE j.employer_id = ?";
  const params: unknown[] = [user.id];

  if (data?.jobId) {
    query += " AND a.job_id = ?";
    params.push(data.jobId);
  }
  query += " ORDER BY a.created_at DESC";

  const rows = db.prepare(query).all(...params) as Record<string, unknown>[];
  return {
    ok: true,
    applications: rows.map((r) => sanitizeApplicationForEmployer(docToApplication(r))),
  };
}

export async function updateApplicationStatusHandler(
  data: z.infer<typeof updateApplicationStatusSchema>,
  explicitToken?: string,
): Promise<{ ok: true; application: StoredApplication } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can update application status." };
  }

  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const appDoc = await mongo.collection("job_applications").findOne({ id: data.applicationId });
      if (!appDoc) return { ok: false, error: "Application not found." };

      // Verify the employer owns the job
      const jobDoc = await mongo.collection("employer_jobs").findOne({ id: appDoc["jobId"] });
      if (!jobDoc || (String(jobDoc["employerId"]) !== user.id && !user.isAdmin)) {
        return { ok: false, error: "You can only manage applications for your own jobs." };
      }

      const updateFields: Record<string, unknown> = {
        status: data.status,
        updatedAt: now,
      };
      if (data.interviewMeetingLink !== undefined) {
        updateFields["interviewMeetingLink"] = data.interviewMeetingLink;
      }

      await mongo
        .collection("job_applications")
        .updateOne({ id: data.applicationId }, { $set: updateFields });
      const updated = await mongo
        .collection("job_applications")
        .findOne({ id: data.applicationId });
      return {
        ok: true,
        application: sanitizeApplicationForEmployer(
          docToApplication(updated as Record<string, unknown>),
        ),
      };
    } catch (err) {
      console.warn("MongoDB updateApplicationStatus error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();

  const appRow = db
    .prepare("SELECT * FROM job_applications WHERE id = ?")
    .get(data.applicationId) as Record<string, unknown> | undefined;
  if (!appRow) return { ok: false, error: "Application not found." };

  const jobRow = db
    .prepare("SELECT * FROM employer_jobs WHERE id = ?")
    .get(String(appRow["job_id"])) as Record<string, unknown> | undefined;
  if (!jobRow || (String(jobRow["employer_id"]) !== user.id && !user.isAdmin)) {
    return { ok: false, error: "You can only manage applications for your own jobs." };
  }

  const fields: string[] = ["status = ?", "updated_at = ?"];
  const values: unknown[] = [data.status, now];
  if (data.interviewMeetingLink !== undefined) {
    fields.push("interview_meeting_link = ?");
    values.push(data.interviewMeetingLink);
  }
  values.push(data.applicationId);
  db.prepare(`UPDATE job_applications SET ${fields.join(", ")} WHERE id = ?`).run(...values);

  const updated = db
    .prepare("SELECT * FROM job_applications WHERE id = ?")
    .get(data.applicationId) as Record<string, unknown>;
  return {
    ok: true,
    application: sanitizeApplicationForEmployer(docToApplication(updated)),
  };
}

function validateAccommodationConfirmations(
  app: StoredApplication,
  confirmations: z.infer<typeof updateInterviewAccommodationsSchema>["confirmations"],
  now: string,
): { ok: true; list: InterviewAccommodationConfirmation[] } | { ok: false; error: string } {
  if (app.status !== "Interview") {
    return {
      ok: false,
      error: "Interview accommodations can only be updated when status is Interview.",
    };
  }
  if (!app.shareAccommodations || !app.accommodations.length) {
    return {
      ok: false,
      error: "This candidate did not share any interview accommodation requests.",
    };
  }

  const allowed = new Set(app.accommodations);
  const byItem = new Map<string, InterviewAccommodationConfirmation>();
  for (const existing of app.accommodationConfirmations ?? []) {
    if (allowed.has(existing.item)) byItem.set(existing.item, existing);
  }

  for (const entry of confirmations) {
    if (!allowed.has(entry.item)) {
      return {
        ok: false,
        error: `"${entry.item}" was not shared by this candidate.`,
      };
    }
    const note = entry.note?.trim() || "";
    const alternative = entry.alternative?.trim() || "";
    if (entry.status === "cannot_provide" && !note) {
      return {
        ok: false,
        error: `Please provide a reason when marking "${entry.item}" as Cannot provide.`,
      };
    }
    byItem.set(entry.item, {
      item: entry.item,
      status: entry.status,
      ...(note ? { note } : {}),
      ...(alternative ? { alternative } : {}),
      updatedAt: now,
    });
  }

  return {
    ok: true,
    list: app.accommodations.map(
      (item) => byItem.get(item) ?? { item, status: "pending" as const },
    ),
  };
}

export async function updateInterviewAccommodationsHandler(
  raw: unknown,
  explicitToken?: string,
): Promise<{ ok: true; application: StoredApplication } | { ok: false; error: string }> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: false, error: "Please sign in." };
  if (user.role !== "employer" && !user.isAdmin) {
    return { ok: false, error: "Only employer accounts can confirm interview accommodations." };
  }

  const parsedResult = updateInterviewAccommodationsSchema.safeParse(raw);
  if (!parsedResult.success) {
    return {
      ok: false,
      error: parsedResult.error.issues[0]?.message || "Invalid accommodation confirmation data.",
    };
  }
  const data = parsedResult.data;
  const now = new Date().toISOString();

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const appDoc = await mongo.collection("job_applications").findOne({ id: data.applicationId });
      if (!appDoc) return { ok: false, error: "Application not found." };

      const jobDoc = await mongo.collection("employer_jobs").findOne({ id: appDoc["jobId"] });
      if (!jobDoc || (String(jobDoc["employerId"]) !== user.id && !user.isAdmin)) {
        return { ok: false, error: "You can only manage applications for your own jobs." };
      }

      const currentApp = docToApplication(appDoc as Record<string, unknown>);
      const validated = validateAccommodationConfirmations(currentApp, data.confirmations, now);
      if (!validated.ok) return validated;

      await mongo
        .collection("job_applications")
        .updateOne(
          { id: data.applicationId },
          { $set: { accommodationConfirmations: validated.list, updatedAt: now } },
        );
      const updated = await mongo
        .collection("job_applications")
        .findOne({ id: data.applicationId });
      return {
        ok: true,
        application: sanitizeApplicationForEmployer(
          docToApplication(updated as Record<string, unknown>),
        ),
      };
    } catch (err) {
      console.warn("MongoDB updateInterviewAccommodations error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();

  const appRow = db
    .prepare("SELECT * FROM job_applications WHERE id = ?")
    .get(data.applicationId) as Record<string, unknown> | undefined;
  if (!appRow) return { ok: false, error: "Application not found." };

  const jobRow = db
    .prepare("SELECT * FROM employer_jobs WHERE id = ?")
    .get(String(appRow["job_id"])) as Record<string, unknown> | undefined;
  if (!jobRow || (String(jobRow["employer_id"]) !== user.id && !user.isAdmin)) {
    return { ok: false, error: "You can only manage applications for your own jobs." };
  }

  const currentApp = docToApplication(appRow);
  const validated = validateAccommodationConfirmations(currentApp, data.confirmations, now);
  if (!validated.ok) return validated;

  db.prepare(
    "UPDATE job_applications SET accommodation_confirmations = ?, updated_at = ? WHERE id = ?",
  ).run(JSON.stringify(validated.list), now, data.applicationId);

  const updated = db
    .prepare("SELECT * FROM job_applications WHERE id = ?")
    .get(data.applicationId) as Record<string, unknown>;
  return {
    ok: true,
    application: sanitizeApplicationForEmployer(docToApplication(updated)),
  };
}

export async function getMyApplicationsHandler(explicitToken?: string): Promise<{
  ok: true;
  applications: StoredApplication[];
}> {
  const user = await getSessionUser(explicitToken);
  if (!user) return { ok: true, applications: [] };

  if (isMongoConfigured()) {
    try {
      const mongo = await getMongoDb();
      const docs = await mongo
        .collection("job_applications")
        .find({ candidateId: user.id })
        .sort({ createdAt: -1 })
        .toArray();
      const jobIds = Array.from(new Set(docs.map((d) => String(d["jobId"]))));
      const jobDocs =
        jobIds.length > 0
          ? await mongo
              .collection("employer_jobs")
              .find({ id: { $in: jobIds } })
              .toArray()
          : [];
      const jobsById = new Map(jobDocs.map((j) => [String(j["id"]), j]));
      return {
        ok: true,
        applications: docs.map((d) => {
          const app = docToApplication(d as Record<string, unknown>);
          const ej = jobsById.get(app.jobId);
          return {
            ...app,
            jobTitle: app.jobTitle || (ej ? String(ej["title"]) : undefined),
            company: app.company || (ej ? String(ej["company"]) : undefined),
            city: app.city || (ej ? String(ej["location"] || "") : undefined),
            workMode: app.workMode || (ej ? String(ej["workMode"] || "") : undefined),
          };
        }),
      };
    } catch (err) {
      console.warn("MongoDB getMyApplications error:", err);
    }
  }

  await ensureSqliteTables();
  const db = await getDatabase();
  const rows = db
    .prepare(
      `SELECT a.*,
              j.title AS job_title,
              j.company AS job_company,
              j.location AS job_location,
              j.work_mode AS job_work_mode
       FROM job_applications a
       LEFT JOIN employer_jobs j ON a.job_id = j.id
       WHERE a.candidate_id = ?
       ORDER BY a.created_at DESC`,
    )
    .all(user.id) as Record<string, unknown>[];
  return { ok: true, applications: rows.map(docToApplication) };
}

// ---------------------------------------------------------------------------
// Email Notifications
// ---------------------------------------------------------------------------

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendApplicationNotification(
  jobDoc: Record<string, unknown>,
  app: StoredApplication,
): Promise<void> {
  try {
    // Find the employer's email
    const employerId = String(jobDoc["employerId"] || jobDoc["employer_id"]);
    let employerEmail: string | null = null;

    if (isMongoConfigured()) {
      try {
        const mongo = await getMongoDb();
        let empDoc = null;
        try {
          empDoc = await mongo.collection("users").findOne({ _id: new ObjectId(employerId) });
        } catch {
          empDoc = await mongo.collection("users").findOne({ id: employerId });
        }
        if (empDoc) employerEmail = String(empDoc["email"]);
      } catch {
        // fall through
      }
    }

    if (!employerEmail) {
      const db = await getDatabase();
      const empRow = db.prepare("SELECT email FROM users WHERE id = ?").get(employerId) as
        { email: string } | undefined;
      if (empRow) employerEmail = empRow.email;
    }

    if (!employerEmail) return;

    const jobTitle = String(jobDoc["title"]);
    const company = String(jobDoc["company"]);
    const subject = `New application for ${jobTitle} at ${company} — Nirbandha`;
    const text = `Hello,

A candidate has applied to your job posting "${jobTitle}" at ${company} on Nirbandha.

Candidate: ${app.candidateName}
Applied: ${app.createdAt}

Sign in to the Nirbandha Employer Portal to review this application.

— Nirbandha`;

    const safeTitle = escapeHtml(jobTitle);
    const safeCompany = escapeHtml(company);
    const safeCandidate = escapeHtml(app.candidateName);
    const safeCreatedAt = escapeHtml(app.createdAt);

    const html = `
      <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #1c1917;">
        <h2 style="color: #0f172a; margin-bottom: 16px;">New application received</h2>
        <p style="font-size: 15px; line-height: 1.5;">A candidate has applied to your job posting <strong>"${safeTitle}"</strong> at <strong>${safeCompany}</strong>.</p>
        <div style="margin: 16px 0; padding: 16px; background: #f5f5f4; border-radius: 8px;">
          <p style="margin: 0; font-size: 14px;"><strong>Candidate:</strong> ${safeCandidate}</p>
          <p style="margin: 4px 0 0; font-size: 14px;"><strong>Applied:</strong> ${safeCreatedAt}</p>
        </div>
        <p style="font-size: 13px; color: #78716c;">Sign in to the Nirbandha Employer Portal to review this application.</p>
      </div>
    `;

    await sendEmail({ to: employerEmail, subject, html, text });
  } catch (err) {
    console.warn("Failed to send application notification:", err);
  }
}
