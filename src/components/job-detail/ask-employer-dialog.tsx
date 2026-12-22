import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Loader2, LogIn, MessageCircleQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useOptionalAuth } from "@/lib/auth-context";
import { ACCESS_FEATURES, type AccessFeature, type Job } from "@/lib/jobs-data";

/**
 * The single Ask-the-employer dialog for this page. The verdict-bar button,
 * the Passport button, the Accessibility details button and the mobile bar
 * all open this same dialog.
 */
export function AskEmployerDialog({
  job,
  open,
  onOpenChange,
  unknownNeeds,
  asked,
  asking,
  onSend,
}: {
  job: Job;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unknownNeeds: AccessFeature[];
  asked: AccessFeature[];
  asking: boolean;
  onSend: (
    needs: AccessFeature[],
    question?: string,
  ) => Promise<{ ok: boolean; sent: number; error?: string }>;
}) {
  const user = useOptionalAuth()?.user;
  const isCandidate = user?.role === "candidate" || user?.isAdmin === true;
  const preselectKey = unknownNeeds.filter((need) => !asked.includes(need)).join(",");
  const [selected, setSelected] = useState<AccessFeature[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelected(preselectKey ? (preselectKey.split(",") as AccessFeature[]) : []);
    setQuestion("");
    setError("");
  }, [open, preselectKey]);

  const toggle = (need: AccessFeature) =>
    setSelected((current) =>
      current.includes(need) ? current.filter((item) => item !== need) : [...current, need],
    );

  const submit = async () => {
    if (!selected.length) {
      setError("Pick at least one need to ask about.");
      return;
    }
    setError("");
    const result = await onSend(selected, question.trim() || undefined);
    if (result.ok) onOpenChange(false);
    else if (result.error) setError(result.error);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Ask the employer</DialogTitle>
          <DialogDescription>
            Pick the needs you want to ask about. Your question is public to every candidate.
          </DialogDescription>
        </DialogHeader>

        {!user ? (
          <div className="space-y-3">
            <p className="text-base text-foreground">
              Sign in as a candidate to ask this employer about the needs that are not stated yet.
            </p>
            <Button asChild className="min-h-[48px] gap-2 rounded-full">
              <Link to="/login">
                <LogIn aria-hidden="true" className="size-4" />
                Sign in to ask
              </Link>
            </Button>
          </div>
        ) : !isCandidate ? (
          <p className="text-base text-foreground">
            Sign in with a candidate account to ask this employer.
          </p>
        ) : (
          <div className="space-y-4">
            {job.sample ? (
              <p className="rounded-xl border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
                This is a sample listing. Answers are illustrative.
              </p>
            ) : null}

            {unknownNeeds.length ? (
              <fieldset>
                <legend className="text-sm font-semibold text-foreground">
                  Needs not stated yet
                </legend>
                <ul className="mt-2 space-y-1">
                  {unknownNeeds.map((need) => (
                    <li key={need} className="flex min-h-[48px] items-center gap-3">
                      <Checkbox
                        id={`ask-need-${need}`}
                        checked={selected.includes(need)}
                        onCheckedChange={() => toggle(need)}
                      />
                      <label htmlFor={`ask-need-${need}`} className="text-base leading-snug">
                        {ACCESS_FEATURES[need]}
                        {asked.includes(need) ? (
                          <span className="ml-2 text-sm text-muted-foreground">
                            (already asked)
                          </span>
                        ) : null}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ) : (
              <p className="text-base text-foreground">
                None of your saved needs are unknown for this job.
              </p>
            )}

            <div>
              <label htmlFor="ask-question" className="text-sm font-semibold text-foreground">
                Add a question (optional)
              </label>
              <textarea
                id="ask-question"
                value={question}
                maxLength={500}
                onChange={(event) => setQuestion(event.target.value)}
                rows={3}
                placeholder="For example: can the interview notes be shared in writing?"
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {error ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-[48px] rounded-full"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="min-h-[48px] gap-2 rounded-full bg-brand text-brand-foreground hover:bg-brand/90"
                disabled={asking || !unknownNeeds.length}
                onClick={() => void submit()}
              >
                {asking ? (
                  <Loader2 aria-hidden="true" className="size-[18px] animate-spin" />
                ) : (
                  <MessageCircleQuestion aria-hidden="true" className="size-[18px]" />
                )}
                {asking ? "Sending…" : "Send question"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
