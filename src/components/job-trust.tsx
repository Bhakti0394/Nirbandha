import { BadgeCheck, CircleDashed, FileSearch, ShieldAlert, ShieldCheck } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import { jobTrust, trustEvidenceLine } from "@/lib/passport";

const STYLES: Record<number, string> = {
  0: "bg-secondary text-muted-foreground border-border",
  1: "bg-amber-500/10 text-amber-800 dark:text-amber-200 border-amber-500/30",
  2: "bg-blue-500/10 text-blue-800 dark:text-blue-200 border-blue-500/30",
  3: "bg-success/15 text-success border-success/30",
  4: "bg-brand/15 text-brand border-brand/30",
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
      className="inline-flex items-center gap-1.5 rounded-full border border-success/40 bg-success/15 px-2.5 py-1 text-xs font-semibold text-success"
      title="All six core access needs are listed or answered by this employer for this role."
    >
      <BadgeCheck aria-hidden="true" className="size-3.5" />
      Accessibility commitments: all core needs stated
    </span>
  );
}

export function JobTrustBadge({ job, showEvidence = false }: { job: Job; showEvidence?: boolean }) {
  const trust = jobTrust(job);
  const auditClean = trust.audit && trust.audit.critical === 0 && !trust.audit.incomplete;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${STYLES[trust.level]}`}
        title={trust.description}
      >
        <TrustIcon level={trust.level} />
        {trust.label}
      </span>
      {trust.audit ? (
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
            auditClean
              ? "bg-brand/15 text-brand border-brand/30"
              : "bg-amber-500/10 text-amber-800 dark:text-amber-200 border-amber-500/30"
          }`}
          title={
            auditClean
              ? "Basic automated checks of the application page found no critical HTML failures. This is not a full accessibility audit and does not replace candidate confirmations."
              : "Basic automated checks of the application page were incomplete or found HTML issues."
          }
        >
          <ShieldCheck aria-hidden="true" className="size-3.5" />
          {auditClean ? "Page check: basic HTML passed" : "Page check: review needed"}
        </span>
      ) : null}
      <AccessCommitmentsBadge job={job} />
      {showEvidence ? (
        <span className="text-xs text-muted-foreground">{trustEvidenceLine(trust)}</span>
      ) : null}
    </div>
  );
}
