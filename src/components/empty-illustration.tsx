/**
 * Small friendly illustration in brand colours for empty and error states.
 * Our own drawing: a document with a magnifier and two soft dots. Purely
 * decorative, so it is hidden from screen readers.
 */
export function EmptyIllustration({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 120"
      aria-hidden="true"
      focusable="false"
      className={`h-[120px] w-[160px] ${className}`}
      fill="none"
    >
      <circle cx="80" cy="60" r="54" fill="var(--color-brand-soft)" />
      <rect
        x="46"
        y="22"
        width="68"
        height="82"
        rx="12"
        fill="var(--color-card)"
        stroke="var(--color-brand)"
        strokeWidth="3"
      />
      <path
        d="M60 42h40M60 54h28M60 66h34"
        stroke="var(--color-border)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle
        cx="98"
        cy="76"
        r="18"
        fill="var(--color-background)"
        stroke="var(--color-brand)"
        strokeWidth="3.5"
      />
      <path
        d="M111 89l13 13"
        stroke="var(--color-foreground)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="34" cy="34" r="5" fill="var(--color-warning)" />
      <circle cx="128" cy="30" r="3.5" fill="var(--color-brand)" />
    </svg>
  );
}
