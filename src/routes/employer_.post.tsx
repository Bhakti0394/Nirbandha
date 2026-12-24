import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleCheck,
  Lock,
  Mail,
  Minus,
  Plus,
  Send,
} from "lucide-react";
import { PortalGate } from "@/components/portal-gate";
import { JobPreviewCard } from "@/components/employer/job-preview-card";
import { useAuth } from "@/lib/auth-context";
import {
  ACCESS_FEATURES,
  CANONICAL_NEEDS,
  NEED_HINTS,
  type AccessFeature,
  type Employment,
  type ExperienceBand,
  type StatementState,
  type WorkMode,
} from "@/lib/jobs-data";
import type { EmployerJob } from "@/lib/jobs.server";
import { createJob, listMyJobs, updateJob } from "@/lib/jobs.functions";
import { NEED_ICONS } from "@/lib/need-icons";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/employer_/post")({
  head: () => ({ meta: [{ title: "Post a job — Nirbandha Employer" }] }),
  validateSearch: (search: Record<string, unknown>): { jobId?: string | undefined } => ({
    jobId: typeof search["jobId"] === "string" && search["jobId"] ? search["jobId"] : undefined,
  }),
  component: () => (
    <PortalGate role="employer">
      <PostJobPage />
    </PortalGate>
  ),
});

const DRAFT_KEY = "nirbandha:employer-post-draft-v1";
const INITIAL_VISIBLE = 7;

type StatementDraft = { state: StatementState | ""; note: string };

type FormState = {
  jobId?: string | undefined;
  title: string;
  description: string;
  responsibilities: string;
  requiredSkills: string;
  preferredSkills: string;
  city: string;
  workMode: WorkMode;
  employmentType: Employment;
  experienceLevel: ExperienceBand;
  salaryRange: string;
  contactEmail: string;
  statements: Record<string, StatementDraft>;
};

const emptyStatements = (): Record<string, StatementDraft> =>
  Object.fromEntries(CANONICAL_NEEDS.map((key) => [key, { state: "", note: "" }]));

const emptyForm = (contactEmail: string): FormState => ({
  title: "",
  description: "",
  responsibilities: "",
  requiredSkills: "",
  preferredSkills: "",
  city: "",
  workMode: "Hybrid",
  employmentType: "Full-time",
  experienceLevel: "2-5 years",
  salaryRange: "",
  contactEmail,
  statements: emptyStatements(),
});

const splitList = (value: string) =>
  value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);

const splitLines = (value: string) =>
  value
    .split(/\n/)
    .map((item) => item.trim().replace(/^[-•*]\s*/, ""))
    .filter(Boolean);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type UserInfo = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isAdmin: boolean;
  companyName?: string | undefined;
  employerStatus?: string | undefined;
};

function companyFor(user: UserInfo | null): string {
  const name = user?.companyName?.trim();
  if (name) return name;
  if (user?.role === "employer") return user.fullName?.trim() || "Employer";
  return "Independent employer";
}

function validateRole(form: FormState, user: UserInfo | null): string | null {
  if (form.title.trim().length < 2) return "Add a job title (at least 2 characters).";
  if (!companyFor(user)) return "Add a company name to your employer profile first.";
  if (form.description.trim().length < 10) {
    return "Add a description of at least 10 characters.";
  }
  if (splitList(form.requiredSkills).length < 1) return "Add at least one required skill.";
  if (form.workMode !== "Remote" && !form.city.trim()) {
    return "Add a city for this role. Only fully remote roles can leave the city empty.";
  }
  if (splitList(form.responsibilities).length > 20) return "List at most 20 responsibilities.";
  if (splitList(form.preferredSkills).length > 30) return "List at most 30 preferred skills.";
  return null;
}

function validateEmail(form: FormState): string | null {
  const email = form.contactEmail.trim();
  if (email && !EMAIL_PATTERN.test(email)) {
    return "Enter a valid access contact email, or leave it empty.";
  }
  return null;
}

function statementPayload(form: FormState) {
  return CANONICAL_NEEDS.filter((key) => form.statements[key]?.state).map((key) => ({
    needKey: key,
    state: form.statements[key]!.state as StatementState,
    note: form.statements[key]!.note.trim().slice(0, 200),
  }));
}

function buildPayload(form: FormState, user: UserInfo | null, status: "draft" | "published") {
  return {
    title: form.title.trim(),
    company: companyFor(user),
    description: form.description.trim(),
    responsibilities: splitLines(form.responsibilities),
    preferredSkills: splitList(form.preferredSkills),
    contactEmail: form.contactEmail.trim(),
    location: form.city.trim(),
    workMode: form.workMode,
    employmentType: form.employmentType,
    experienceLevel: form.experienceLevel,
    skills: splitList(form.requiredSkills),
    salaryRange: form.salaryRange.trim() || undefined,
    accessibilityFeatures: [] as { key: string; status: "employer-provided" }[],
    inclusionFeatures: [] as string[],
    applicationUrl: "",
    statements: statementPayload(form),
    status,
  };
}

function formFromJob(job: EmployerJob): FormState {
  const statements = emptyStatements();
  for (const statement of job.accessStatements ?? []) {
    if (statement.needKey in statements) {
      statements[statement.needKey] = {
        state: statement.state,
        note: statement.note ?? "",
      };
    }
  }
  return {
    jobId: job.id,
    title: job.title,
    description: job.description,
    responsibilities: (job.responsibilities ?? []).join("\n"),
    requiredSkills: (job.skills ?? []).join(", "),
    preferredSkills: (job.preferredSkills ?? []).join(", "),
    city: job.location === "Remote (India)" ? "" : job.location,
    workMode: job.workMode,
    employmentType: job.employmentType,
    experienceLevel: job.experienceLevel,
    salaryRange: job.salaryRange ?? "",
    contactEmail: job.contactEmail ?? "",
    statements,
  };
}

const SIGNAL_LABEL: Record<StatementState, string> = {
  yes: "Yes",
  no: "No",
  not_sure: "Not sure yet",
};

function PostJobPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const editJobId = search.jobId;

  const [form, setForm] = useState<FormState>(() => {
    if (typeof window !== "undefined" && !editJobId) {
      try {
        const raw = window.localStorage.getItem(DRAFT_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as FormState;
          if (parsed && typeof parsed.title === "string") {
            return { ...emptyForm(parsed.contactEmail ?? ""), ...parsed, jobId: undefined };
          }
        }
      } catch {
        // ignore an unreadable local draft
      }
    }
    return emptyForm("");
  });
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingJob, setLoadingJob] = useState(Boolean(editJobId));
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [originalStatus, setOriginalStatus] = useState<"draft" | "published" | "closed">("draft");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const savingRef = useRef(false);
  const jobIdRef = useRef<string | undefined>(undefined);
  const formRef = useRef(form);
  formRef.current = form;

  // Load an existing job when editing from My jobs.
  useEffect(() => {
    if (!editJobId) return;
    let active = true;
    (async () => {
      try {
        const result = await listMyJobs({ data: undefined });
        const job = result.ok ? result.jobs.find((item) => item.id === editJobId) : undefined;
        if (!active) return;
        if (job) {
          jobIdRef.current = job.id;
          setForm(formFromJob(job));
          setOriginalStatus(job.status);
          setStep(1);
        } else {
          setError("That job was not found in your account.");
        }
      } catch {
        if (active) setError("Could not load this job. Try again.");
      } finally {
        if (active) setLoadingJob(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [editJobId]);

  // Local autosave so a refresh does not lose what the employer typed.
  useEffect(() => {
    if (typeof window === "undefined" || editJobId) return;
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      // storage may be unavailable in private mode
    }
  }, [form, editJobId]);

  const emailBase = user?.email ?? "";

  const draftStatus = useCallback(
    (): "draft" | "published" => (originalStatus === "published" ? "published" : "draft"),
    [originalStatus],
  );

  const saveDraft = useCallback(
    async (silent: boolean): Promise<string | undefined> => {
      const current = formRef.current;
      const roleError = validateRole(current, user as UserInfo | null);
      const emailError = validateEmail(current);
      if (roleError || emailError) {
        if (!silent) setError(roleError || emailError);
        return undefined;
      }
      const knownId = current.jobId ?? jobIdRef.current;
      if (savingRef.current) return knownId;
      savingRef.current = true;
      try {
        const payload = buildPayload(current, user as UserInfo | null, draftStatus());
        let result: { ok: true; job: EmployerJob } | { ok: false; error: string };
        if (knownId) {
          result = await updateJob({ data: { ...payload, jobId: knownId } });
        } else {
          result = await createJob({ data: payload });
        }
        if (!result.ok) {
          if (!silent) setError(result.error);
          return undefined;
        }
        const savedJob = result.job;
        if (savedJob?.id) {
          jobIdRef.current = savedJob.id;
          if (!current.jobId) setForm((previous) => ({ ...previous, jobId: savedJob.id }));
        }
        setLastSavedAt(
          new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
        );
        if (!silent) {
          setError(null);
          toast.success("Draft saved.");
        }
        return savedJob?.id ?? current.jobId;
      } catch (err) {
        if (!silent) {
          setError(
            err instanceof Error && err.message
              ? err.message
              : "Could not save the draft. Check the fields and try again.",
          );
        }
        return undefined;
      } finally {
        savingRef.current = false;
      }
    },
    [user, draftStatus],
  );
  const saveDraftRef = useRef(saveDraft);
  saveDraftRef.current = saveDraft;

  // Server autosave: debounce after the employer reaches the accessibility step.
  useEffect(() => {
    if (loadingJob) return;
    if (step < 2) return;
    if (validateRole(form, user as UserInfo | null)) return;
    const timer = window.setTimeout(() => {
      if (validateRole(formRef.current, user as UserInfo | null)) return;
      void saveDraftRef.current(true);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [form, step, user, loadingJob]);

  // Start a new draft with the employer's account email only after auth loads.
  useEffect(() => {
    if (!editJobId && !form.contactEmail && emailBase) {
      setForm((previous) =>
        previous.contactEmail ? previous : { ...previous, contactEmail: emailBase },
      );
    }
  }, [editJobId, emailBase, form.contactEmail]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setError(null);
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const setStatement = (key: AccessFeature, state: StatementState) => {
    setError(null);
    setForm((previous) => ({
      ...previous,
      statements: {
        ...previous.statements,
        [key]: { state, note: previous.statements[key]?.note ?? "" },
      },
    }));
  };

  const setNote = (key: AccessFeature, note: string) => {
    setForm((previous) => ({
      ...previous,
      statements: {
        ...previous.statements,
        [key]: {
          state: previous.statements[key]?.state ?? "",
          note: note.slice(0, 200),
        },
      },
    }));
  };

  const goTo = (next: 1 | 2 | 3) => {
    setError(null);
    if (next >= 2) {
      const roleError = validateRole(form, user as UserInfo | null);
      if (roleError) {
        setError(roleError);
        setStep(1);
        return;
      }
    }
    if (next >= 3) {
      const emailError = validateEmail(form);
      if (emailError) {
        setError(emailError);
        setStep(2);
        return;
      }
    }
    setStep(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const publish = async () => {
    const roleError = validateRole(form, user as UserInfo | null);
    const emailError = validateEmail(form);
    if (roleError || emailError) {
      setError(roleError || emailError);
      return;
    }
    if (savingRef.current) await saveDraft(true);
    setPublishing(true);
    setError(null);
    try {
      const current = formRef.current;
      const payload = buildPayload(current, user as UserInfo | null, "published");
      const existingId = current.jobId ?? jobIdRef.current;
      let result: { ok: true; job: EmployerJob } | { ok: false; error: string };
      if (existingId) {
        result = await updateJob({
          data: { ...payload, jobId: existingId, status: "published" },
        });
      } else {
        result = await createJob({ data: payload });
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      try {
        window.localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      toast.success("Job published. Candidates can see it in Jobs now.");
      void navigate({ to: "/employer/jobs" });
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not publish the job. Check the fields and try again.",
      );
    } finally {
      setPublishing(false);
    }
  };

  const company = companyFor(user as UserInfo | null);
  const stated = useMemo(
    () => statementPayload(form).filter((item) => item.state !== "not_sure").length,
    [form],
  );
  const nodeCount = useMemo(() => statementPayload(form).length, [form]);
  const visibleNeeds = showAll ? CANONICAL_NEEDS : CANONICAL_NEEDS.slice(0, INITIAL_VISIBLE);
  const previewStatements = useMemo(
    () =>
      statementPayload(form)
        .filter((item) => item.state !== "not_sure")
        .map((item) => ({
          needKey: item.needKey,
          state: item.state,
          note: item.note,
        })),
    [form],
  );

  const pending = user?.role === "employer" && user.employerStatus !== "approved";

  if (loadingJob) {
    return (
      <div className="nb-page-bg min-h-screen">
        <div className="mx-auto max-w-3xl px-4 py-16 text-sm text-muted-foreground">
          Loading your job…
        </div>
      </div>
    );
  }

  return (
    <div className="nb-page-bg min-h-screen">
      <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-ink">
          {editJobId ? "EDIT JOB" : "NEW JOB"} · STEP {step} OF 3
        </p>
        <h1 className="mt-1 font-serif text-4xl font-semibold leading-tight text-foreground sm:text-5xl">
          {step === 1
            ? "Tell candidates about the role"
            : step === 2
              ? "What can you tell candidates?"
              : "Review and publish"}
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-foreground/80">
          {step === 1
            ? "Start with the role itself. You can change any field later."
            : step === 2
              ? 'Say what is true today. Everything you state appears in the job\'s Accessibility Passport with your name and the date. Anything you leave out shows as "not stated yet".'
              : "Check the role and the accessibility details. What you see in the preview is what candidates get."}
        </p>

        <ol className="mt-5 flex flex-wrap items-center gap-2" aria-label="Post a job steps">
          {(
            [
              { id: 1 as const, label: "Role" },
              { id: 2 as const, label: "Accessibility" },
              { id: 3 as const, label: "Review and publish" },
            ] as const
          ).map((item) => {
            const done = step > item.id;
            const active = step === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => goTo(item.id)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "inline-flex min-h-[48px] items-center gap-2 rounded-full border px-4 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : done
                        ? "border-brand/40 bg-card text-foreground"
                        : "border-border bg-card text-muted-foreground",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full text-xs font-bold",
                      active
                        ? "bg-brand text-brand-foreground"
                        : done
                          ? "bg-brand-soft text-brand-ink"
                          : "border border-border bg-background text-muted-foreground",
                    )}
                  >
                    {done ? <Check className="size-4" /> : item.id}
                  </span>
                  {item.label}
                </button>
              </li>
            );
          })}
        </ol>

        {pending ? (
          <p
            role="status"
            className="mt-5 rounded-2xl border border-warning/60 bg-warning/15 p-4 text-sm text-foreground"
          >
            <strong>{company}</strong> is awaiting approval. You can fill in the form and save a
            draft; publishing opens after an administrator approves the company.
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-5 rounded-2xl border border-destructive/50 bg-destructive/10 p-4 text-sm font-medium text-destructive"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
          <div className="min-w-0">
            {step === 1 ? (
              <section aria-labelledby="role-heading" className="nb-card p-5 sm:p-8">
                <h2 id="role-heading" className="font-serif text-3xl text-foreground">
                  Role details
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Saved automatically once the required fields are filled.
                </p>
                <div className="mt-5 grid gap-4">
                  <Field label="Job title" htmlFor="post-title" required>
                    <input
                      id="post-title"
                      type="text"
                      value={form.title}
                      onChange={(event) => update("title", event.target.value)}
                      maxLength={200}
                      placeholder="For example: UI/UX Designer"
                      className={INPUT_CLASS}
                      required
                    />
                  </Field>
                  <Field
                    label="Description"
                    htmlFor="post-description"
                    hint="What the role does and what a typical week looks like."
                    required
                  >
                    <textarea
                      id="post-description"
                      value={form.description}
                      onChange={(event) => update("description", event.target.value)}
                      maxLength={5000}
                      rows={5}
                      className={TEXTAREA_CLASS}
                      required
                    />
                  </Field>
                  <Field
                    label="Responsibilities"
                    htmlFor="post-responsibilities"
                    hint="One per line. Optional."
                  >
                    <textarea
                      id="post-responsibilities"
                      value={form.responsibilities}
                      onChange={(event) => update("responsibilities", event.target.value)}
                      rows={4}
                      className={TEXTAREA_CLASS}
                    />
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="Required skills"
                      htmlFor="post-skills"
                      hint="Separate with commas."
                      required
                    >
                      <input
                        id="post-skills"
                        type="text"
                        value={form.requiredSkills}
                        onChange={(event) => update("requiredSkills", event.target.value)}
                        placeholder="Figma, User research"
                        className={INPUT_CLASS}
                        required
                      />
                    </Field>
                    <Field
                      label="Preferred skills"
                      htmlFor="post-preferred"
                      hint="Separate with commas. Optional."
                    >
                      <input
                        id="post-preferred"
                        type="text"
                        value={form.preferredSkills}
                        onChange={(event) => update("preferredSkills", event.target.value)}
                        placeholder="Design systems, Prototyping"
                        className={INPUT_CLASS}
                      />
                    </Field>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label="City"
                      htmlFor="post-city"
                      hint="Required unless the role is fully remote."
                    >
                      <input
                        id="post-city"
                        type="text"
                        value={form.city}
                        onChange={(event) => update("city", event.target.value)}
                        maxLength={100}
                        placeholder="Bengaluru"
                        className={INPUT_CLASS}
                      />
                    </Field>
                    <Field label="Work mode" htmlFor="post-work-mode" required>
                      <select
                        id="post-work-mode"
                        value={form.workMode}
                        onChange={(event) => update("workMode", event.target.value as WorkMode)}
                        className={INPUT_CLASS}
                      >
                        <option value="Remote">Remote</option>
                        <option value="Hybrid">Hybrid</option>
                        <option value="On-site">On-site</option>
                      </select>
                    </Field>
                    <Field label="Employment type" htmlFor="post-employment" required>
                      <select
                        id="post-employment"
                        value={form.employmentType}
                        onChange={(event) =>
                          update("employmentType", event.target.value as Employment)
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Full-time">Full-time</option>
                        <option value="Part-time">Part-time</option>
                        <option value="Contract">Contract</option>
                        <option value="Internship">Internship</option>
                      </select>
                    </Field>
                    <Field label="Experience" htmlFor="post-experience" required>
                      <select
                        id="post-experience"
                        value={form.experienceLevel}
                        onChange={(event) =>
                          update("experienceLevel", event.target.value as ExperienceBand)
                        }
                        className={INPUT_CLASS}
                      >
                        <option value="Fresher">Fresher</option>
                        <option value="0-2 years">0-2 years</option>
                        <option value="2-5 years">2-5 years</option>
                        <option value="5+ years">5+ years</option>
                      </select>
                    </Field>
                  </div>
                  <Field
                    label="Salary range"
                    htmlFor="post-salary"
                    hint="Optional. For example: ₹8–12 LPA."
                  >
                    <input
                      id="post-salary"
                      type="text"
                      value={form.salaryRange}
                      onChange={(event) => update("salaryRange", event.target.value)}
                      maxLength={100}
                      className={INPUT_CLASS}
                    />
                  </Field>
                  <p className="text-sm text-muted-foreground">
                    Posting as <strong className="text-foreground">{company}</strong>. Contact email
                    for access questions is set in the next step.
                  </p>
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  <button
                    type="button"
                    onClick={() => void saveDraft(false)}
                    className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Save draft
                  </button>
                  <button
                    type="button"
                    onClick={() => goTo(2)}
                    className="nb-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Next: Accessibility
                    <ArrowRight aria-hidden="true" className="size-4" />
                  </button>
                </div>
              </section>
            ) : null}

            {step === 2 ? (
              <section aria-labelledby="access-heading" className="nb-card p-5 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 id="access-heading" className="font-serif text-3xl text-foreground">
                      Accessibility details
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Saved automatically. You can change any answer later.
                      {lastSavedAt ? ` Last saved ${lastSavedAt}.` : ""}
                    </p>
                  </div>
                </div>
                <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Hiring and workplace
                </p>
                <ul className="mt-2" aria-label="Accessibility needs">
                  {visibleNeeds.map((key) => {
                    const current = form.statements[key] ?? { state: "", note: "" };
                    const Icon = NEED_ICONS[key];
                    const label = ACCESS_FEATURES[key];
                    const hint =
                      key === "remote_work"
                        ? `Matches the work mode on this listing: ${form.workMode}.`
                        : (NEED_HINTS[key] ?? "");
                    return (
                      <li
                        key={key}
                        data-need-row={key}
                        className="border-t border-border py-4 first:border-t-0"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <span
                              aria-hidden="true"
                              className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-brand/30 bg-brand-soft text-brand-ink"
                            >
                              <Icon className="size-5" strokeWidth={1.8} />
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-foreground">{label}</p>
                              <p className="text-sm text-muted-foreground">{hint}</p>
                            </div>
                          </div>
                          <div
                            role="group"
                            aria-label={`${label}: is this available?`}
                            className="flex shrink-0 flex-wrap gap-1 rounded-full border border-border bg-background/60 p-1"
                          >
                            {(["yes", "no", "not_sure"] as const).map((state) => {
                              const selected = current.state === state;
                              return (
                                <button
                                  key={state}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => setStatement(key, state)}
                                  className={cn(
                                    "inline-flex min-h-[48px] min-w-[48px] items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4",
                                    selected
                                      ? state === "yes"
                                        ? "border-brand bg-brand text-brand-foreground"
                                        : state === "no"
                                          ? "border-destructive bg-destructive text-white"
                                          : "border-warning bg-warning text-foreground"
                                      : "border-transparent bg-transparent text-foreground hover:bg-secondary",
                                  )}
                                >
                                  {selected ? (
                                    <Check aria-hidden="true" className="size-4" />
                                  ) : null}
                                  {SIGNAL_LABEL[state]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                        {current.state ? (
                          <div className="mt-3 sm:pl-14">
                            <label
                              htmlFor={`note-${key}`}
                              className="text-xs font-semibold text-muted-foreground"
                            >
                              Note for {label.toLowerCase()} (optional, up to 200 characters)
                            </label>
                            <input
                              id={`note-${key}`}
                              type="text"
                              value={current.note}
                              maxLength={200}
                              onChange={(event) => setNote(key, event.target.value)}
                              placeholder={
                                key === "remote_work"
                                  ? `For example: ${form.workMode}, 3 days a week in the office`
                                  : "Add a short detail candidates should know"
                              }
                              className={cn(INPUT_CLASS, "mt-1 min-h-[48px]")}
                            />
                            <span className="mt-1 block text-right text-xs text-muted-foreground">
                              {current.note.length} / 200
                            </span>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAll((value) => !value)}
                    aria-expanded={showAll}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showAll ? (
                      <Minus aria-hidden="true" className="size-4" />
                    ) : (
                      <Plus aria-hidden="true" className="size-4" />
                    )}
                    {showAll
                      ? "Show fewer items"
                      : `Show ${CANONICAL_NEEDS.length - INITIAL_VISIBLE} more items`}
                  </button>
                  <p className="text-sm text-muted-foreground">
                    {stated} of {CANONICAL_NEEDS.length} stated
                    {nodeCount > stated ? ` · ${nodeCount - stated} marked not sure yet` : ""}
                  </p>
                </div>

                <div className="mt-6 border-t border-border pt-5">
                  <label
                    htmlFor="post-contact-email"
                    className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                  >
                    Who can candidates contact about access?
                  </label>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <div className="relative min-w-0 flex-1">
                      <Mail
                        aria-hidden="true"
                        className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      />
                      <input
                        id="post-contact-email"
                        type="email"
                        value={form.contactEmail}
                        onChange={(event) => update("contactEmail", event.target.value)}
                        maxLength={254}
                        placeholder="access@yourcompany.example"
                        className={cn(INPUT_CLASS, "pl-11")}
                      />
                    </div>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Shown on the job for access questions only. The Q&amp;A thread never shows
                    anyone&apos;s access needs.
                  </p>
                </div>

                <div className="mt-5 flex items-start gap-3 rounded-2xl border border-warning/60 bg-warning/15 p-4 text-sm text-foreground">
                  <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <p>
                    Only state what is true. Candidates can ask follow-up questions, and your
                    answers become public. Nirbandha does not verify employer claims.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  <button
                    type="button"
                    onClick={() => goTo(1)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    Back to role
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void saveDraft(false)}
                      className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Save draft
                    </button>
                    <button
                      type="button"
                      onClick={() => goTo(3)}
                      className="nb-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Review and publish
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                  </div>
                </div>
              </section>
            ) : null}

            {step === 3 ? (
              <section aria-labelledby="review-heading" className="nb-card p-5 sm:p-8">
                <h2 id="review-heading" className="font-serif text-3xl text-foreground">
                  Review
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Check the role and accessibility details before you publish.
                </p>
                <dl className="mt-5 grid gap-4 sm:grid-cols-2">
                  <SummaryItem label="Job title" value={form.title.trim() || "Not set"} />
                  <SummaryItem label="Company" value={company} />
                  <SummaryItem
                    label="Location and work mode"
                    value={`${form.city.trim() || (form.workMode === "Remote" ? "Remote (India)" : "Not set")} · ${form.workMode}`}
                  />
                  <SummaryItem
                    label="Type and experience"
                    value={`${form.employmentType} · ${form.experienceLevel}`}
                  />
                  <SummaryItem
                    label="Salary range"
                    value={form.salaryRange.trim() || "Not stated"}
                  />
                  <SummaryItem
                    label="Access contact"
                    value={form.contactEmail.trim() || "Not provided"}
                  />
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      About the role
                    </dt>
                    <dd className="mt-1 whitespace-pre-line text-sm text-foreground">
                      {form.description.trim() || "Not set"}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Skills
                    </dt>
                    <dd className="mt-1 text-sm text-foreground">
                      Required: {splitList(form.requiredSkills).join(", ") || "Not set"}
                      {splitList(form.preferredSkills).length > 0
                        ? ` · Preferred: ${splitList(form.preferredSkills).join(", ")}`
                        : ""}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Accessibility details ({stated} of {CANONICAL_NEEDS.length} stated)
                    </dt>
                    <dd className="mt-2">
                      {statementPayload(form).length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          No accessibility details stated yet. Candidates will see Unknown and can
                          ask questions.
                        </p>
                      ) : (
                        <ul className="flex flex-wrap gap-2">
                          {statementPayload(form).map((item) => (
                            <li
                              key={item.needKey}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary px-3 py-1 text-sm text-foreground"
                            >
                              {ACCESS_FEATURES[item.needKey]}: {SIGNAL_LABEL[item.state]}
                            </li>
                          ))}
                        </ul>
                      )}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  <button
                    type="button"
                    onClick={() => goTo(2)}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ArrowLeft aria-hidden="true" className="size-4" />
                    Back to accessibility
                  </button>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void saveDraft(false)}
                      className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Save draft
                    </button>
                    <button
                      type="button"
                      onClick={() => void publish()}
                      disabled={publishing}
                      className="nb-btn-primary inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    >
                      <Send aria-hidden="true" className="size-4" />
                      {publishing
                        ? "Publishing…"
                        : originalStatus === "published"
                          ? "Update published job"
                          : "Publish job"}
                    </button>
                  </div>
                </div>
                <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
                  <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  Publishing makes this job visible to every visitor, signed in or not. You can
                  edit, unpublish or close it later from My jobs.{" "}
                  <Link
                    to="/employer/jobs"
                    search={{}}
                    className="font-semibold text-brand underline underline-offset-2"
                  >
                    Go to My jobs
                  </Link>
                </p>
              </section>
            ) : null}
          </div>

          {step >= 2 ? (
            <div className="lg:sticky lg:top-24">
              <JobPreviewCard
                title={form.title}
                company={company}
                city={form.city}
                workMode={form.workMode}
                statements={previewStatements}
                contactEmail={form.contactEmail}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const INPUT_CLASS =
  "min-h-[48px] w-full rounded-2xl border border-border bg-card px-4 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const TEXTAREA_CLASS =
  "min-h-[120px] w-full rounded-2xl border border-border bg-card px-4 py-3 text-base leading-relaxed text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

function Field({
  label,
  htmlFor,
  hint,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-foreground">
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </label>
      {hint ? (
        <p className="mb-1.5 text-xs text-muted-foreground">{hint}</p>
      ) : (
        <div className="mb-1.5" />
      )}
      {children}
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-base text-foreground">{value}</dd>
    </div>
  );
}
