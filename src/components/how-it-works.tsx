import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { HelpCircle, ListChecks } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { GUIDE_OPEN_EVENT } from "@/components/onboarding-guide";
import { HOW_IT_WORKS_STEPS, SHOW_START_HERE_EVENT } from "@/lib/first-run";

/**
 * Persistent "How it works" help button for the header. It opens the whole
 * story in one short panel: say what helps you work, see jobs rated for your
 * needs, ask the employer about unknowns, apply with a request.
 */
export function HowItWorksButton() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="How it works"
          title="How it works"
          className="inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <HelpCircle aria-hidden="true" className="size-5" strokeWidth={1.8} />
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto rounded-[26px] border-border bg-card">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl font-normal text-foreground">
            How Nirbandha works
          </DialogTitle>
          <DialogDescription className="text-base text-muted-foreground">
            Four short steps, from your needs to a job application.
          </DialogDescription>
        </DialogHeader>
        <ol className="mt-2 space-y-[8px]">
          {HOW_IT_WORKS_STEPS.map((step, index) => (
            <li
              key={step.title}
              className="flex gap-[8px] rounded-2xl border border-border bg-background p-3"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand text-base font-bold text-brand-foreground"
              >
                {index + 1}
              </span>
              <div className="min-w-0">
                <h3 className="font-serif text-lg text-foreground">{step.title}</h3>
                <p className="mt-1 text-base text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-[8px]">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event(SHOW_START_HERE_EVENT));
            }}
            className="nb-btn-primary inline-flex min-h-[48px] items-center gap-[8px] rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ListChecks aria-hidden="true" className="size-5" strokeWidth={1.8} />
            Show my Start here steps
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event(GUIDE_OPEN_EVENT));
            }}
            className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 text-base font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Open the guided tour
          </button>
          <Link
            to="/jobs"
            search={{ q: "" }}
            onClick={() => setOpen(false)}
            className="inline-flex min-h-[48px] items-center rounded-full px-4 text-base font-semibold text-brand underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Go to jobs
          </Link>
        </div>
      </DialogContent>
    </Dialog>
  );
}
