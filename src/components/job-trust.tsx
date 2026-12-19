import { BadgeCheck, CircleDashed, FileSearch, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import { jobTrust, trustEvidenceLine } from "@/lib/passport";

const STYLES: Record<number, string> = {
  0: "bg-secondary text-foreground border-border",
  1: "bg-warning/15 text-foreground border-warning/60",
  2: "bg-brand-soft text-brand-ink border-brand/40",
  3: "bg-brand-soft text-brand-ink border-brand/50",
  4: "bg-brand text-brand-foreground border-brand",
};

function TrustIcon({ level }: { level: number }) {
  if (level === 0) return <CircleDashed aria-hidden="true" className="size-3.5" />;
  if (level === 1) return <ShieldAlert aria-hidden="true" className="size-3.5" />;
  if (level === 2) return <FileSearch aria-hidden="true" className="size-3.5" />;
  if (level === 3) return <BadgeCheck aria-hidden="true" className="size-3.5" />;
  return <ShieldCheck aria-hidden="true" className="size-3.5" />;
}

/**
 * Evidence-based trust for a listing. The level is earned from what can be
 * checked — an employer answer, a candidate confirmation, or an audited page —
 * and every listing shows how many candidates confirmed and when.
 */
export function AccessCommitmentsBadge({ job }: { job: Job }) {
  if (!job.accessCommitment) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/15 px-2.5 py-1 text-base font-semibold text-foreground"
      title="All six core access needs are listed or answered by this employer for this role."
    >
      <BadgeCheck aria-hidden="true" className="size-3.5" />
      Accessibility commitments: all core needs stated
    </span>
  );
}

export function JobTrustBadge({ job, showEvidence = false }: { job: Job; showEvidence?: boolean }) {
  const trust = jobTrust(job);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-base font-semibold ${STYLES[trust.level]}`}
        title={trust.description}
      >
        <TrustIcon level={trust.level} />
        {trust.label}
      </span>
      <AccessCommitmentsBadge job={job} />
      {showEvidence ? (
        <span className="text-base text-muted-foreground">{trustEvidenceLine(trust)}</span>
      ) : null}
    </div>
  );
}
