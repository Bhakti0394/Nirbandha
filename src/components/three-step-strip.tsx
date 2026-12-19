import { THREE_STEPS } from "@/lib/first-run";

/**
 * Short 3-step strip that explains the story on the home page and on /jobs
 * for a new visitor. Purely a helper list, so it uses plain numbers, no icons.
 */
export function ThreeStepStrip({ className = "" }: { className?: string }) {
  return (
    <ol
      aria-label="How Nirbandha works"
      className={`flex flex-wrap items-center gap-[8px] text-base text-foreground ${className}`}
    >
      {THREE_STEPS.map((step, index) => (
        <li
          key={step}
          className="inline-flex min-h-[36px] items-center gap-[8px] rounded-full border border-border bg-card px-3"
        >
          <span
            aria-hidden="true"
            className="flex size-6 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-foreground"
          >
            {index + 1}
          </span>
          <span>{step}</span>
        </li>
      ))}
    </ol>
  );
}
