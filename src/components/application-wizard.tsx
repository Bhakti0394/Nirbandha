import { useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  CheckCircle2,
  ClipboardCopy,
  Eye,
  Lock,
  Loader2,
  Mic,
  Pencil,
  Square,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import type { Job } from "@/lib/jobs-data";
import { useAppState, type Profile } from "@/lib/app-state";
import { generateAccommodationRequest } from "@/lib/ai.functions";
import { useTextToSpeech, useVoiceSearch } from "@/lib/speech";
import { applyToJob } from "@/lib/jobs.functions";
import { saveUserProfile } from "@/lib/auth.functions";
import { scoreJob } from "@/lib/matching";
import { useAuth } from "@/lib/auth-context";

/* ------------------------------------------------------------------ */
/*  Constants                                                          */
/* ------------------------------------------------------------------ */

const STEPS = ["Your details", "Optional requests", "Review & submit"] as const;

export const ACCOMMODATIONS = [
  "Accessible interview",
  "Screen-reader-compatible assessment",
  "Captioned interview / live subtitles",
  "Indian Sign Language (ISL) interpreter",
  "Written questions / chat-based interview",
  "Wheelchair / step-free physical accessibility",
  "Ergonomic seating or adaptive physical setup",
  "Additional assessment time (e.g. 1.5x / 2x)",
  "Plain-language instructions & advance agenda",
  "Quiet, low-distraction interview space",
  "Remote interview",
  "Flexible scheduling / rest breaks",
  "Other",
];

/** Deterministic template used when AI is unavailable — never fabricated AI output. */
export function fallbackAccommodationRequest(selections: string[], roleTitle: string) {
  if (!selections.length) return "";
  const list =
    selections.length === 1
      ? selections[0]!
      : `${selections.slice(0, -1).join(", ")} and ${selections[selections.length - 1]!}`;
  return `I would appreciate ${list.toLowerCase()} during the hiring process for the ${roleTitle} role. Please let me know if alternative arrangements are available.`;
}

type WizardData = {
  fullName: string;
  preferredName: string;
  email: string;
  headline: string;
  resumeName: string;
  resumeText: string;
  accommodations: string[];
  accNote: string;
  requestText: string;
  shareRequests: boolean;
  pronouns: string;
  legalName: string;
  shareDisplayName: boolean;
  shareLegalName: boolean;
  sharePronouns: boolean;
  q1: string;
  extraNote: string;
};

/**
 * Build the application payload from the wizard and the saved profile.
 *
 * The match score here is for the candidate's own preview only. The server
 * recomputes it from the stored profile before saving, so it cannot be edited
 * from the browser.
 */
export function buildApplicationPayload(
  data: WizardData,
  profile: Profile,
  job: Job,
): ApplicationPayload {
  const coverLetter = [data.q1.trim(), data.extraNote.trim()].filter(Boolean).join("\n\n");
  const accommodationNote =
    data.requestText.trim() ||
    (data.accNote.trim()
      ? data.accNote
      : fallbackAccommodationRequest(data.accommodations, job.title));
  return {
    jobId: job.id,
    ...(data.email.trim() ? { contactEmail: data.email.trim() } : {}),
    resumeName: data.resumeName.trim() || "No resume attached",
    resumeText: data.resumeText || "",
    coverLetter,
    accommodations: data.accommodations,
    // Stored privately; employers only see it when shareAccommodations is true.
    accommodationNote,
    shareAccommodations: data.shareRequests,
    preferredName: data.shareDisplayName ? data.preferredName.trim() : "",
    shareDisplayName: data.shareDisplayName,
    matchScore: scoreJob(profile, job).total,
  };
}

export type ApplicationPayload = {
  jobId: string;
  contactEmail?: string;
  resumeName: string;
  resumeText: string;
  coverLetter: string;
  accommodations: string[];
  accommodationNote: string;
  shareAccommodations: boolean;
  preferredName: string;
  shareDisplayName: boolean;
  matchScore: number;
};

function initFromProfile(p: Profile): WizardData {
  return {
    fullName: p.name,
    preferredName: p.displayName,
    email: p.email,
    headline: p.headline,
    resumeName: p.resumeName,
    resumeText: p.resumeText,
    accommodations: [],
    accNote: "",
    requestText: "",
    shareRequests: p.shareAccessibilityWithEmployers || p.shareAccommodationsByDefault,
    pronouns: p.pronouns,
    legalName: p.legalName,
    shareDisplayName: p.shareDisplayName,
    shareLegalName: p.shareLegalName,
    sharePronouns: p.sharePronouns,
    q1: "",
    extraNote: "",
  };
}

/* ------------------------------------------------------------------ */
/*  Information-sharing preview (Feature 2)                            */
/* ------------------------------------------------------------------ */

function SharingPreview({ data }: { data: WizardData }) {
  const display = data.shareDisplayName && data.preferredName.trim() ? data.preferredName.trim() : data.fullName;
  return (
    <section aria-labelledby="sharing-heading" className="surface-card p-5 sm:p-6">
      <h3 id="sharing-heading" className="text-lg font-semibold">What the employer will receive</h3>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">Name</dt><dd className="font-medium">{display}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Contact email</dt><dd className="break-all font-medium">{data.email}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Resume</dt><dd className="font-medium">{data.resumeText.trim() ? data.resumeName || "Resume text included" : "Not included"}</dd></div>
        <div><dt className="text-sm text-muted-foreground">Application note</dt><dd className="font-medium">{data.q1.trim() || data.extraNote.trim() ? "Included" : "Not included"}</dd></div>
      </dl>
      <p className="mt-4 flex items-center gap-2 rounded-xl bg-secondary/50 p-3 text-sm"><Lock aria-hidden="true" className="size-4 shrink-0 text-brand"/> Your disability and other private profile information are not sent. Accommodation requests are shared only with your permission.</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Wizard                                                             */
/* ------------------------------------------------------------------ */

export function ApplicationWizard({ job, canSubmit = true }: { job: Job; canSubmit?: boolean }) {
  const { profile, saveProfile, apply } = useWizardDeps();
  const { user } = useAuth();
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [submitError, setSubmitError] = useState("");
  const [step, setStep] = useState(0);
  const [data, setData] = useState<WizardData>(() => ({ ...initFromProfile(profile), fullName: user?.fullName || profile.name, email: user ? user.email : profile.email, shareRequests: false }));
  const [announcement, setAnnouncement] = useState("");
  const [submitted, setSubmitted] = useState<null | { date: string; sharedRequests: boolean }>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const tts = useTextToSpeech();
  const applyToJobFn = useServerFn(applyToJob);
  const saveUserProfileFn = useServerFn(saveUserProfile);

  const set = <K extends keyof WizardData>(key: K, value: WizardData[K]) =>
    setData((p) => ({ ...p, [key]: value }));

  /* ---- Accommodation request assistant (Feature 5) ---- */
  const genRequest = useServerFn(generateAccommodationRequest);
  const [requestLoading, setRequestLoading] = useState(false);
  const [requestSource, setRequestSource] = useState<"ai" | "template" | null>(null);

  const generateRequest = async () => {
    if (!data.accommodations.length) return;
    setRequestLoading(true);
    try {
      const res = await genRequest({
        data: {
          roleTitle: job.title,
          selections: data.accommodations,
          note: data.accNote,
        },
      });
      if (res.ok) {
        set("requestText", res.request);
        setRequestSource("ai");
      } else {
        set("requestText", fallbackAccommodationRequest(data.accommodations, job.title));
        setRequestSource("template");
      }
    } catch {
      set("requestText", fallbackAccommodationRequest(data.accommodations, job.title));
      setRequestSource("template");
    } finally {
      setRequestLoading(false);
    }
  };

  /* ---- Voice assistance (Feature 6) ---- */
  type VoiceTarget = "q1" | "extraNote" | "accNote";
  const [voiceTarget, setVoiceTarget] = useState<VoiceTarget | null>(null);
  const voice = useVoiceSearch((text) => {
    if (!voiceTarget) return;
    setData((p) => {
      const existing = p[voiceTarget];
      return { ...p, [voiceTarget]: existing ? `${existing} ${text}` : text };
    });
    setAnnouncement(`Voice captured for review: ${text}`);
  });

  const question = useMemo(
    () =>
      `Why are you interested in the ${job.title} role at ${job.company}, and what makes you a strong fit?`,
    [job.title, job.company],
  );

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()) && !data.email.trim().endsWith(".invalid");
  const canContinue = step !== 0 || (data.fullName.trim() !== "" && emailValid);

  const goToStep = (next: number) => {
    setStep(next);
    setAnnouncement(`Step ${next + 1} of ${STEPS.length}: ${STEPS[next]}`);
    window.scrollTo({ top: 0, behavior: "instant" });
    window.requestAnimationFrame(() => stepHeading.current?.focus());
  };

  const submit = async () => {
    if (submitting || !emailValid || !canSubmit) return;
    setSubmitError("");
    setSubmitting(true);
    const payload = buildApplicationPayload(data, profile, job);
    const updatedProfile: Profile = {
      ...profile,
      name: data.fullName.trim(),
      displayName: data.preferredName.trim(),
      email: data.email.trim(),
      headline: data.headline.trim(),
      resumeName: data.resumeName.trim(),
      resumeText: data.resumeText,
      pronouns: data.pronouns.trim(),
      legalName: data.legalName.trim(),
      shareDisplayName: data.shareDisplayName,
      shareLegalName: data.shareLegalName,
      sharePronouns: data.sharePronouns,
    };

    try {
      // Persist the profile first so the server can compute the match score
      // from saved, candidate-owned data rather than trusting the browser.
      try {
        await saveUserProfileFn({
          data: { profile: updatedProfile as unknown as Record<string, unknown> },
        });
      } catch {
        // A profile sync failure should not block the application itself.
      }
      const response = await applyToJobFn({ data: payload });

      if (!response.ok) {
        setSubmitError(response.error || "We couldn't submit your application. Please try again.");
        toast.error(response.error || "We couldn't submit your application. Please try again.");
        return;
      }

      // Persist identity preferences back to the profile.
      saveProfile(updatedProfile);
      apply({
        ...payload,
        jobTitle: job.title, company: job.company, city: job.city, workMode: job.workMode,
        nextStep: "Your application has been sent to the employer.",
      });
      tts.stop();
      voice.stop();
      setSubmitted({
        date: response.application.createdAt.slice(0, 10),
        sharedRequests: data.shareRequests,
      });
      setAnnouncement("Application submitted.");
      toast.success("Application submitted");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "We couldn't submit your application.");
      toast.error(error instanceof Error ? error.message : "We couldn't submit your application.");
    } finally {
      setSubmitting(false);
    }
  };

  /* ---------------- Confirmation screen (Feature 8) ---------------- */
  if (submitted) {
    return (
      <div className="space-y-6">
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
        <section
          aria-labelledby="submitted-heading"
          className="surface-card border-brand/30 bg-brand-soft p-6"
        >
          <h2 id="submitted-heading" className="flex items-center gap-2 text-2xl font-bold">
            <CheckCircle2 aria-hidden="true" className="size-6 text-success" />
            Application submitted
          </h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">Status</dt>
              <dd className="mt-1 inline-flex items-center rounded-full bg-brand/15 px-2.5 py-1 text-sm font-semibold text-brand">
                Submitted
              </dd>
            </div>
            <div className="rounded-md border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">Date applied</dt>
              <dd className="mt-1 font-semibold">{submitted.date}</dd>
            </div>
            <div className="rounded-md border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">Job</dt>
              <dd className="mt-1 font-semibold">{job.title}</dd>
            </div>
            <div className="rounded-md border border-border bg-background p-3">
              <dt className="text-xs text-muted-foreground">Employer</dt>
              <dd className="mt-1 font-semibold">{job.company}</dd>
            </div>
            <div className="rounded-md border border-border bg-background p-3 sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Accessibility request status</dt>
              <dd className="mt-1 flex items-center gap-2 text-sm font-semibold">
                {submitted.sharedRequests ? (
                  <>
                    <Eye aria-hidden="true" className="size-4 text-brand" />
                    Shared with employer
                  </>
                ) : (
                  <>
                    <Lock aria-hidden="true" className="size-4 text-success" />
                    Kept private on Nirbandha
                  </>
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-xs text-muted-foreground">
            Your application status and interview details will update when the employer changes
            them.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild className="min-h-11">
              <Link to="/applications">Track application</Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/jobs" search={{ q: "" }}>
                Browse more jobs
              </Link>
            </Button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <nav aria-label="Application steps" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
        <ol className="grid grid-cols-3 gap-2 text-sm">
          {STEPS.map((title, i) => (
            <li key={title} aria-current={i === step ? "step" : undefined} className={`flex min-w-0 flex-col gap-2 rounded-xl px-3 py-2 sm:flex-row sm:items-center ${i === step ? "bg-brand-soft font-semibold text-brand-ink" : "text-muted-foreground"}`}>
              <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${i <= step ? "bg-brand text-brand-foreground" : "bg-secondary text-foreground"}`}>{i < step ? <CheckCircle2 className="size-4" aria-hidden="true"/> : i+1}</span>
              <span>{title}</span>
            </li>
          ))}
        </ol>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true"><div className="h-full rounded-full bg-brand" style={{width: ((step+1)/STEPS.length*100)+"%"}}/></div>
      </nav>
      <h2 ref={stepHeading} tabIndex={-1} className="sr-only">Step {step+1}: {STEPS[step]}</h2>
      {/* STEP 1 — Personal information */}
      {step === 0 && (
        <section aria-labelledby="s1-heading" className="surface-card space-y-4 p-5">
          <h2 id="s1-heading" className="text-xl font-semibold">
            Contact details
          </h2>
          <p className="text-sm text-muted-foreground">
            Your account name and contact details are used for this application.
          </p>
          <div>
            <label htmlFor="w-name" className="block text-sm font-medium">
              Full name *
            </label>
            <Input
              id="w-name"
              className="mt-1.5 min-h-11"
              required
              value={data.fullName}
              readOnly
              autoComplete="name"
            />
          </div>
          <div>
            <label htmlFor="w-email" className="block text-sm font-medium">
              Email *
            </label>
            <Input
              id="w-email"
              type="email"
              maxLength={254}
              className="mt-1.5 min-h-11"
              required
              value={data.email}
              onChange={(e) => set("email", e.target.value)}
              autoComplete="email"
              aria-invalid={data.email.length > 0 && !emailValid}
              aria-describedby="contact-help"
            />
            <p id="contact-help" className="mt-1 text-sm text-muted-foreground">Use an email where the employer can contact you. This does not change your login email.</p>
          </div>
          <div>
            <label htmlFor="w-headline" className="block text-sm font-medium">
              Professional headline (optional)
            </label>
            <Input
              id="w-headline"
              className="mt-1.5 min-h-11"
              value={data.headline}
              onChange={(e) => set("headline", e.target.value)}
            />
          </div>
        </section>
      )}

      {/* STEP 2 — Resume */}
      {step === 0 && (
        <section aria-labelledby="s2-heading" className="surface-card space-y-4 p-5">
          <h2 id="s2-heading" className="text-xl font-semibold">
            Resume
          </h2>
          <div>
            <label htmlFor="w-resume-name" className="block text-sm font-medium">
              Resume label (optional)
            </label>
            <Input
              id="w-resume-name"
              className="mt-1.5 min-h-11"
              value={data.resumeName}
              onChange={(e) => set("resumeName", e.target.value)}
              placeholder="e.g. Software developer resume"
            />
          </div>
          <div>
            <label htmlFor="w-resume-text" className="block text-sm font-medium">
              Resume content (optional)
            </label>
            <Textarea
              id="w-resume-text"
              rows={5}
              maxLength={50000}
              className="mt-1.5"
              value={data.resumeText}
              onChange={(e) => set("resumeText", e.target.value)}
              placeholder="Paste your resume text or use the resume builder…"
            />
          </div>
          <p className="text-sm text-muted-foreground">Only the resume text is sent, not a file. You can apply without a resume.</p>
          <p className="text-sm">
            <Link to="/resume-builder" className="font-semibold text-brand underline">
              Need a resume? Build an accessible one.
            </Link>
          </p>
        </section>
      )}

      {step === 1 && <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">These sections are optional. Open any that you need, or choose Review application to skip them.</div>}
      {/* STEP 3 — Accessibility & Accommodation (Features 4 + 5) */}
      {step === 1 && (
        <details className="surface-card p-5">
          <summary className="min-h-11 cursor-pointer text-lg font-semibold">Interview accommodations (optional)</summary>
          <section aria-labelledby="s3-heading" className="mt-4 space-y-4">
          <h2 id="s3-heading" className="text-xl font-semibold">
            Would you like to request an accommodation?
          </h2>
          <p className="text-sm text-muted-foreground">
            Entirely optional. Your selection does not disclose your disability automatically.
          </p>
          <fieldset>
            <legend className="text-sm font-medium">Select any that apply</legend>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {ACCOMMODATIONS.map((a) => {
                const id = `acc-w-${a.replace(/\W+/g, "-").toLowerCase()}`;
                const checked = data.accommodations.includes(a);
                return (
                  <li key={a} className="flex items-center gap-2">
                    <Checkbox
                      id={id}
                      checked={checked}
                      className="size-5"
                      onCheckedChange={() =>
                        set(
                          "accommodations",
                          checked
                            ? data.accommodations.filter((x) => x !== a)
                            : [...data.accommodations, a],
                        )
                      }
                    />
                    <label htmlFor={id} className="text-sm">
                      {a}
                    </label>
                  </li>
                );
              })}
            </ul>
          </fieldset>
          <div>
            <label htmlFor="w-acc-note" className="block text-sm font-medium">
              Anything else to add? (optional)
            </label>
            <Textarea
              id="w-acc-note"
              rows={2}
              className="mt-1.5"
              value={data.accNote}
              onChange={(e) => set("accNote", e.target.value)}
            />
          </div>

          <div className="rounded-md border border-border bg-secondary/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Your request</h3>
              <Button
                onClick={generateRequest}
                disabled={!data.accommodations.length || requestLoading}
                size="sm"
                className="min-h-11"
              >
                {requestLoading ? (
                  <>
                    <Loader2 aria-hidden="true" className="animate-spin" /> Drafting…
                  </>
                ) : (
                  <>Generate Request</>
                )}
              </Button>
            </div>
            {!data.requestText ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Select accommodations and generate a professional request draft. Only your selected
                options are used — nothing medical is inferred.
              </p>
            ) : (
              <>
                <label htmlFor="w-request" className="sr-only">
                  Accommodation request text (editable)
                </label>
                <Textarea
                  id="w-request"
                  rows={4}
                  className="mt-2"
                  value={data.requestText}
                  onChange={(e) => {
                    set("requestText", e.target.value);
                    setRequestSource(null);
                  }}
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-label="Copy request text"
                    onClick={() =>
                      navigator.clipboard
                        .writeText(data.requestText)
                        .then(() => toast.success("Request copied"))
                        .catch(() => toast.error("Copy failed — select the text manually."))
                    }
                  >
                    <ClipboardCopy aria-hidden="true" /> Copy
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    aria-label="Edit request text"
                    onClick={() => document.getElementById("w-request")?.focus()}
                  >
                    <Pencil aria-hidden="true" /> Edit
                  </Button>
                  {tts.supported && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-11"
                      aria-label="Listen to request text"
                      onClick={() =>
                        tts.state === "idle" ? tts.play(data.requestText) : tts.stop()
                      }
                    >
                      {tts.state === "idle" ? (
                        <>
                          <Volume2 aria-hidden="true" /> Listen
                        </>
                      ) : (
                        <>
                          <Square aria-hidden="true" /> Stop
                        </>
                      )}
                    </Button>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {requestSource === "ai"
                      ? "Drafted by AI from your selected options only."
                      : requestSource === "template"
                        ? "Standard template built from your selected options."
                        : "Edited by you."}
                  </span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-start gap-3 rounded-md border border-border bg-secondary/50 p-3">
            <Switch
              id="w-share-req"
              checked={data.shareRequests}
              onCheckedChange={(v) => set("shareRequests", v)}
            />
            <label htmlFor="w-share-req" className="text-sm">
              Share this request with the employer
              <span className="block text-muted-foreground">
                Off by default. If off, it stays private on Nirbandha.
              </span>
            </label>
          </div>
        </section></details>
      )}

      {step === 1 && (
        <details className="surface-card p-5">
          <summary className="min-h-11 cursor-pointer text-lg font-semibold">Preferred name (optional)</summary>
          <div className="mt-3 space-y-4">
            <div><label htmlFor="w-prefname" className="block text-sm font-medium">Name you prefer</label><Input id="w-prefname" className="mt-1.5 min-h-11" value={data.preferredName} onChange={e=>set("preferredName",e.target.value)} /></div>
            <div className="flex items-center gap-3"><Switch id="w-share-display" checked={data.shareDisplayName} onCheckedChange={v=>set("shareDisplayName",v)} /><label htmlFor="w-share-display" className="text-sm">Use preferred name in this application</label></div>
          </div>
        </details>
      )}

      {/* STEP 5 — Application Questions (Feature 6) */}
      {step === 1 && (
        <details className="surface-card p-5">
          <summary className="min-h-11 cursor-pointer text-lg font-semibold">Add a message to the employer (optional)</summary>
          <section aria-labelledby="s5-heading" className="mt-4 space-y-5">
          <h2 id="s5-heading" className="text-xl font-semibold">
            Application Questions
          </h2>

          <div className="rounded-md border border-border bg-secondary/50 p-4">
            <h3 className="text-base font-semibold">{question}</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {tts.supported && (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  onClick={() => (tts.state === "idle" ? tts.play(question) : tts.stop())}
                >
                  {tts.state === "idle" ? (
                    <>
                      <Volume2 aria-hidden="true" /> Read Question
                    </>
                  ) : (
                    <>
                      <Square aria-hidden="true" /> Stop reading
                    </>
                  )}
                </Button>
              )}
              {voice.supported && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11"
                  aria-pressed={voice.listening && voiceTarget === "q1"}
                  aria-label={
                    voice.listening && voiceTarget === "q1" ? "Stop voice input" : "Answer by voice"
                  }
                  onClick={() => {
                    if (voice.listening && voiceTarget === "q1") {
                      voice.stop();
                      return;
                    }
                    setVoiceTarget("q1");
                    voice.start();
                  }}
                >
                  <Mic aria-hidden="true" />
                  {voice.listening && voiceTarget === "q1" ? "Stop recording" : "Answer by Voice"}
                </Button>
              )}
            </div>
            <label htmlFor="w-q1" className="mt-3 block text-sm font-medium">
              Your answer (review before submitting)
            </label>
            <Textarea
              id="w-q1"
              rows={6}
              className="mt-1.5"
              value={data.q1}
              onChange={(e) => set("q1", e.target.value)}
              placeholder="Type or dictate your answer. Nothing is submitted automatically — you confirm on the next step."
            />
          </div>

          <div>
            <label htmlFor="w-extra" className="block text-sm font-medium">
              Anything else you want the employer to know (optional)
            </label>
            <Textarea
              id="w-extra"
              rows={3}
              className="mt-1.5"
              value={data.extraNote}
              onChange={(e) => set("extraNote", e.target.value)}
            />
            {voice.supported && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2 min-h-11"
                aria-pressed={voice.listening && voiceTarget === "extraNote"}
                onClick={() => {
                  if (voice.listening && voiceTarget === "extraNote") {
                    voice.stop();
                    return;
                  }
                  setVoiceTarget("extraNote");
                  voice.start();
                }}
              >
                <Mic aria-hidden="true" />
                {voice.listening && voiceTarget === "extraNote"
                  ? "Stop recording"
                  : "Answer by Voice"}
              </Button>
            )}
          </div>

          <p className="text-xs text-muted-foreground">
            Voice transcriptions appear above for your review. You must press Submit on the final
            step — nothing is ever submitted automatically.
          </p>
        </section></details>
      )}

      {/* STEP 6 — Review & Submit (Features 2 + 7) */}
      {step === 2 && (
        <div className="space-y-6">
          <section aria-labelledby="s6-heading" className="surface-card p-5">
            <h2 id="s6-heading" className="text-2xl font-bold">Review your application</h2>
            <p className="mt-2 text-sm text-muted-foreground">Check the information below. Nothing is sent until you select Submit application.</p>
          </section>

          <SharingPreview data={data} />

          <section aria-labelledby="rev-acc-heading" className="surface-card p-5">
            <h3 id="rev-acc-heading" className="text-lg font-semibold">
              Accommodation request
            </h3>
            <p className="mt-2 text-sm">
              {data.accommodations.length
                ? data.requestText.trim() ||
                  data.accNote.trim() ||
                  fallbackAccommodationRequest(data.accommodations, job.title)
                : "No accommodations requested."}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Will be{" "}
              {data.shareRequests ? "shared with the employer" : "kept private on Nirbandha"}.
            </p>
          </section>

          <div className="flex flex-wrap gap-2">
            {[0, 1].map((i) => (
              <Button
                key={i}
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => goToStep(i)}
              >
                <Pencil aria-hidden="true" />
                Edit {STEPS[i]}
              </Button>
            ))}
          </div>

          {submitError ? <p role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm text-destructive">{submitError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => goToStep(1)}>
              Back
            </Button>
            <Button
              className="min-h-11"
              disabled={submitting || !canSubmit || !data.fullName.trim() || !emailValid}
              onClick={submit}
            >
              {submitting ? "Submitting…" : "Submit Application"}
            </Button>
          </div>
        </div>
      )}

      {/* Navigation */}
      {step < 2 && (
        <div className="flex justify-between gap-3">
          <Button
            variant="outline"
            className="min-h-11"
            disabled={step === 0}
            onClick={() => goToStep(step - 1)}
          >
            Back
          </Button>
          <Button className="min-h-11" disabled={!canContinue} onClick={() => goToStep(step + 1)}>
            {step === 0 ? "Continue to optional requests" : "Review application"}
          </Button>
        </div>
      )}
    </div>
  );
}

/* The wizard only needs pieces of app-state; kept local to avoid widening State. */
function useWizardDeps() {
  const { profile, saveProfile, apply } = useAppState();
  return { profile, saveProfile, apply };
}
