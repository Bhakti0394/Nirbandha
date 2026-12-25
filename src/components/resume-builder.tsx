import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ChevronRight,
  FileText,
  Keyboard,
  Loader2,
  Mic,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ResumeFairCheck } from "@/components/resume-fair-check";
import { ResumeFitPanel } from "@/components/resume-fit-panel";
import { ResumeSpeakMode } from "@/components/resume-speak-mode";
import { useAppState, type Profile } from "@/lib/app-state";
import { extractResumeText } from "@/lib/resume-file";
import { parseResumeText, type ParsedResume } from "@/lib/resume-parser";
import {
  QUESTIONS,
  answerFor,
  buildResumeText,
  firstUnansweredQuestion,
  withAnswer,
} from "@/lib/resume-questions";
import { removeBiasDetail, type BiasFinding } from "@/lib/resume-bias-check";
import { addSkillToProfile } from "@/lib/resume-fit";
import { SPEECH_PRIVACY_NOTE } from "@/lib/resume-voice";
import { cn } from "@/lib/utils";

type BuilderMode = "speak" | "type" | "upload";

const START_MODES: {
  key: BuilderMode;
  title: string;
  description: string;
  Icon: typeof Mic;
}[] = [
  { key: "speak", title: "Speak it", description: "Janvi asks, you talk.", Icon: Mic },
  { key: "type", title: "Type it", description: "Answer one question at a time.", Icon: Keyboard },
  {
    key: "upload",
    title: "Upload it",
    description: "Start from an existing resume.",
    Icon: Upload,
  },
];

function applyParsedResume(profile: Profile, parsed: ParsedResume, fileName: string): Profile {
  const next = {
    ...profile,
    name: parsed.name || profile.name,
    displayName: parsed.name || profile.displayName,
    headline: parsed.headline || profile.headline,
    email: parsed.email || profile.email,
    skills: Array.from(new Set([...profile.skills, ...parsed.skills])),
    education: parsed.education || profile.education,
    experience: parsed.experience || profile.experience,
    experienceBand: parsed.experienceBand || profile.experienceBand,
    careerInterests: parsed.careerInterests || profile.careerInterests,
    certifications: parsed.certifications || profile.certifications,
    preferredLocation: parsed.preferredLocation || profile.preferredLocation,
    workPreference: parsed.workPreference || profile.workPreference,
    resumeName: fileName,
  } satisfies Profile;

  return { ...next, resumeText: parsed.rawText || buildResumeText(next) };
}

export function ResumeBuilder({
  initialMode,
}: {
  initialMode?: BuilderMode | undefined;
} = {}) {
  const { profile, saveProfile, allJobs } = useAppState();
  const [mode, setMode] = useState<BuilderMode>(initialMode ?? "type");
  const [draft, setDraft] = useState<Profile>(profile);
  const [questionIndex, setQuestionIndex] = useState(() => firstUnansweredQuestion(profile));
  const [answer, setAnswer] = useState(() => {
    const firstQuestion = QUESTIONS[firstUnansweredQuestion(profile)];
    return firstQuestion ? answerFor(profile, firstQuestion.key) : "";
  });
  const [isUploading, setIsUploading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const question = QUESTIONS[questionIndex];
  const progress = Math.round((questionIndex / QUESTIONS.length) * 100);
  const liveDraft = useMemo(
    () => (question ? withAnswer(draft, question.key, answer) : draft),
    [answer, draft, question],
  );
  const resumeText = useMemo(() => buildResumeText(liveDraft), [liveDraft]);

  useEffect(() => {
    if (isEditing) return;
    const nextIndex = firstUnansweredQuestion(profile);
    setDraft(profile);
    setQuestionIndex(nextIndex);
    setAnswer(nextIndex < QUESTIONS.length ? answerFor(profile, QUESTIONS[nextIndex]!.key) : "");
  }, [isEditing, profile]);

  const moveTo = (nextIndex: number, nextDraft = draft) => {
    setQuestionIndex(nextIndex);
    const nextQuestion = QUESTIONS[nextIndex];
    setAnswer(nextQuestion ? answerFor(nextDraft, nextQuestion.key) : "");
  };

  const saveAnswer = () => {
    if (!question) return;
    setIsEditing(true);
    const nextDraft = liveDraft;

    setDraft(nextDraft);
    moveTo(Math.min(questionIndex + 1, QUESTIONS.length), nextDraft);
  };

  const handleUpload = async (file: File) => {
    setIsEditing(true);
    setIsUploading(true);
    try {
      const rawText = await extractResumeText(file);
      const parsed = parseResumeText(rawText, file.name);
      const nextDraft = applyParsedResume(draft, parsed, file.name);
      setDraft(nextDraft);
      const nextIndex = QUESTIONS.findIndex((item) => !answerFor(nextDraft, item.key));
      moveTo(nextIndex === -1 ? QUESTIONS.length : nextIndex, nextDraft);
      toast.success("Resume imported. Janvi will ask only for missing details.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read that resume.");
    } finally {
      setIsUploading(false);
    }
  };

  const finish = () => {
    const finalProfile: Profile = {
      ...draft,
      resumeName:
        draft.resumeName ||
        `${(draft.displayName || draft.name || "My").replace(/\s+/g, "_")}_Resume`,
      resumeText,
    };
    setDraft(finalProfile);
    saveProfile(finalProfile);
    setSaved(true);
    toast.success("Your resume draft has been saved to your Nirbandha profile.");
  };

  const keepSpokenAnswer = (spoken: string) => {
    if (!question) return;
    setIsEditing(true);
    const nextDraft = withAnswer(draft, question.key, spoken);
    setDraft(nextDraft);
    moveTo(Math.min(questionIndex + 1, QUESTIONS.length), nextDraft);
  };

  const skipSpokenQuestion = () => {
    setIsEditing(true);
    moveTo(Math.min(questionIndex + 1, QUESTIONS.length));
  };

  const backSpokenQuestion = () => {
    setIsEditing(true);
    moveTo(Math.max(questionIndex - 1, 0));
  };

  const addFitSkill = (skill: string) => {
    setIsEditing(true);
    const nextDraft = addSkillToProfile(liveDraft, skill);
    setDraft(nextDraft);
    if (question?.key === "skills") setAnswer(nextDraft.skills.join(", "));
  };

  const removeFinding = (finding: BiasFinding) => {
    setIsEditing(true);
    const cleaned = removeBiasDetail(liveDraft, finding);
    setDraft(cleaned);
    if (question) setAnswer(answerFor(cleaned, question.key));
  };

  const readyCard = (
    <div className="rounded-[28px] border border-border bg-card p-5 text-center sm:p-6">
      <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-success/10 text-success">
        <Check className="size-6" />
      </span>
      <h2 className="mt-3 font-display text-xl font-semibold">Your resume draft is ready.</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Review it on the right, then save it to use for matching and applications.
      </p>
      <Button type="button" className="mt-4 min-h-12 gap-1.5" onClick={finish}>
        <FileText className="size-4" /> {saved ? "Saved to profile" : "Save resume to profile"}
      </Button>
      {saved && (
        <Button type="button" variant="outline" className="mt-2 min-h-12" asChild>
          <Link to="/profile">Review or export resume</Link>
        </Button>
      )}
    </div>
  );

  const questionCard = question ? (
    <div className="rounded-[28px] border border-border bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand">
          Janvi asks · {questionIndex + 1} of {QUESTIONS.length}
        </p>
        <span className="text-xs text-muted-foreground">{progress}% complete</span>
      </div>
      <Progress value={progress} className="mt-2" aria-label="Resume progress" />
      <h2 className="mt-5 font-display text-xl font-semibold">{question.prompt}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{question.hint}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        Use your own words—full sentences, short notes, or bullet points are all fine.
      </p>
      <div className="mt-4">
        {question.multiline ? (
          <Textarea
            value={answer}
            onChange={(event) => {
              setIsEditing(true);
              setAnswer(event.target.value);
            }}
            rows={6}
            placeholder="Type or dictate your answer…"
            aria-label={question.title}
          />
        ) : (
          <Input
            value={answer}
            onChange={(event) => {
              setIsEditing(true);
              setAnswer(event.target.value);
            }}
            placeholder="Type or dictate your answer…"
            aria-label={question.title}
          />
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" onClick={saveAnswer} className="min-h-12 gap-1.5">
          Continue <ChevronRight className="size-4" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="min-h-12"
          onClick={() => {
            setIsEditing(true);
            moveTo(questionIndex + 1);
          }}
        >
          Skip for now
        </Button>
      </div>
    </div>
  ) : (
    readyCard
  );

  const uploadCard = (
    <div className="rounded-[28px] border border-brand/30 bg-brand/5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand text-brand-foreground">
          <Upload className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-xl font-semibold">Already have a resume?</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload a PDF, DOCX, or TXT file. Its details are read in the browser and used to prefill
            the builder; Janvi only asks about the gaps.
          </p>
        </div>
      </div>
      <input
        id="resume-builder-upload"
        type="file"
        accept=".pdf,.docx,.txt,.md"
        className="peer sr-only"
        disabled={isUploading}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleUpload(file);
          event.currentTarget.value = "";
        }}
      />
      <label
        htmlFor="resume-builder-upload"
        className="mt-4 flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-brand/60 bg-background px-4 py-3 text-sm font-semibold text-brand hover:bg-brand/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
      >
        {isUploading ? (
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
        ) : (
          <Upload className="size-4" />
        )}
        {isUploading ? "Reading resume…" : "Upload existing resume"}
      </label>
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="max-w-3xl">
        <Badge variant="outline" className="border-brand/40 bg-brand/5 text-brand">
          <Sparkles className="mr-1.5 size-3.5" /> Janvi Resume Builder
        </Badge>
        <h1 className="mt-3 font-display text-3xl font-bold tracking-tight">
          Build your resume, one answer at a time.
        </h1>
        <p className="mt-2 text-muted-foreground">
          Speak your answers, type them, or upload an existing resume. Janvi asks short questions
          and creates a clean, ATS-friendly draft as you answer.
        </p>
      </div>

      <section aria-label="Choose how to build your resume" className="mt-7">
        <div className="grid gap-4 sm:grid-cols-3">
          {START_MODES.map(({ key, title, description, Icon }) => {
            const selected = mode === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                data-start-card={key}
                onClick={() => setMode(key)}
                className={cn(
                  "flex min-h-[112px] w-full flex-col items-start gap-3 rounded-[28px] border-2 p-5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  selected
                    ? "border-brand bg-brand/5 shadow-sm"
                    : "border-border bg-card hover:bg-secondary",
                )}
              >
                <span
                  className={cn(
                    "flex size-14 shrink-0 items-center justify-center rounded-2xl",
                    selected ? "bg-brand text-brand-foreground" : "bg-secondary text-brand",
                  )}
                >
                  <Icon className="size-7" aria-hidden="true" />
                </span>
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="font-display text-lg font-semibold">{title}</span>
                  {selected && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand">
                      <Check className="size-4" aria-hidden="true" /> Selected
                    </span>
                  )}
                </span>
                <span className="text-sm text-muted-foreground">{description}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">Take your time. Nothing is timed.</p>
        <p className="mt-1 text-xs text-muted-foreground">{SPEECH_PRIVACY_NOTE}</p>
      </section>

      <div className="mt-7 grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section aria-label="Resume questions" className="space-y-5">
          {mode === "upload" && uploadCard}
          {mode === "speak" &&
            (question ? (
              <ResumeSpeakMode
                question={question}
                questionNumber={questionIndex + 1}
                total={QUESTIONS.length}
                onKeep={keepSpokenAnswer}
                onSkip={skipSpokenQuestion}
                onBack={backSpokenQuestion}
                onSwitchToType={() => setMode("type")}
              />
            ) : (
              readyCard
            ))}
          {mode === "type" && questionCard}

          <ResumeFairCheck profile={liveDraft} onRemove={removeFinding} />
        </section>

        <section aria-label="Live resume preview and job fit" className="space-y-5">
          <div
            aria-label="Live resume preview"
            role="region"
            className="rounded-[28px] border border-border bg-card p-5 shadow-sm sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div>
                <h2 className="font-display text-xl font-semibold">Live resume preview</h2>
                <p className="text-xs text-muted-foreground">Updates as you type</p>
              </div>
              <Badge variant="secondary">ATS-friendly</Badge>
            </div>
            <article className="mt-5 space-y-5 text-sm">
              <header>
                <h3 className="text-2xl font-bold">
                  {liveDraft.displayName || liveDraft.name || "Your name"}
                </h3>
                <p className="mt-1 font-medium text-brand">
                  {liveDraft.headline || "Your professional headline"}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {[liveDraft.email, liveDraft.preferredLocation, liveDraft.workPreference]
                    .filter(Boolean)
                    .join(" · ") || "Contact details will appear here"}
                </p>
              </header>

              <ResumePreviewSection title="Skills">
                {liveDraft.skills.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {liveDraft.skills.map((skill) => (
                      <Badge key={skill} variant="secondary">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <PreviewEmpty text="Add skills to make your strengths easy to scan." />
                )}
              </ResumePreviewSection>
              <ResumePreviewSection title="Experience & projects">
                {liveDraft.experience ? (
                  <p className="whitespace-pre-wrap">{liveDraft.experience}</p>
                ) : (
                  <PreviewEmpty text="Your roles, projects, and achievements will appear here." />
                )}
              </ResumePreviewSection>
              <ResumePreviewSection title="Education">
                {liveDraft.education ? (
                  <p className="whitespace-pre-wrap">{liveDraft.education}</p>
                ) : (
                  <PreviewEmpty text="Your education and training will appear here." />
                )}
              </ResumePreviewSection>
              {liveDraft.certifications && (
                <ResumePreviewSection title="Certifications & awards">
                  <p className="whitespace-pre-wrap">{liveDraft.certifications}</p>
                </ResumePreviewSection>
              )}
            </article>
          </div>

          <ResumeFitPanel profile={liveDraft} jobs={allJobs} onAddSkill={addFitSkill} />
        </section>
      </div>
    </div>
  );
}

function ResumePreviewSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="border-b border-border pb-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        {title}
      </h4>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function PreviewEmpty({ text }: { text: string }) {
  return <p className="text-sm italic text-muted-foreground">{text}</p>;
}
