import { CircleDashed, ShieldCheck, Building2, Accessibility } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import {
  TRANSPARENCY_HELP,
  TRANSPARENCY_LABEL,
  accessTransparency,
  accessibilityFit,
  inclusionTransparency,
  transparencyCounts,
  type TransparencyRow,
} from "@/lib/accessibility";
import { Progress } from "@/components/ui/progress";

function LevelIcon({ level }: { level: TransparencyRow["level"] }) {
  if (level === "employer")
    return <Building2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand" />;
  return (
    <CircleDashed aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
  );
}

function Rows({ rows }: { rows: TransparencyRow[] }) {
  return (
    <ul className="mt-3 space-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="flex items-start gap-2">
          <LevelIcon level={r.level} />
          <span>
            <span className={r.level === "unspecified" ? "text-muted-foreground" : "font-medium"}>
              {r.label}
            </span>
            <span className="text-muted-foreground"> — {TRANSPARENCY_LABEL[r.level]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TransparencyLegend() {
  return (
    <dl className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
      {(["employer", "unspecified"] as const).map((level) => (
        <div key={level} className="rounded-md border border-border bg-secondary/40 p-2">
          <dt className="flex items-center gap-1.5 font-semibold text-foreground">
            <LevelIcon level={level} />
            {TRANSPARENCY_LABEL[level]}
          </dt>
          <dd className="mt-1">{TRANSPARENCY_HELP[level]}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AccessibilityTransparencyCard({ job }: { job: Job }) {
  const counts = transparencyCounts(job);
  return (
    <section aria-labelledby="transparency-heading" className="surface-card p-5">
      <h2 id="transparency-heading" className="text-xl font-semibold">
        Accessibility &amp; Inclusion
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Shown exactly as the employer supplied it. Nirbandha does not independently verify these
        claims and never adds accessibility claims on an employer's behalf.
      </p>
      <TransparencyLegend />
      <p className="mt-3 text-xs text-muted-foreground">
        Employer provided: {counts.employer} • Not specified: {counts.unspecified}
      </p>

      <h3 className="mt-5 text-sm font-semibold">Hiring &amp; workplace accessibility</h3>
      <Rows rows={accessTransparency(job)} />

      <h3 className="mt-5 text-sm font-semibold">Inclusion information</h3>
      <Rows rows={inclusionTransparency(job)} />
    </section>
  );
}

export function AccessibilityFitCard({ job, preferences }: { job: Job; preferences: string[] }) {
  const fit = accessibilityFit(preferences, job);
  return (
    <section aria-labelledby="fit-heading" className="surface-card p-5">
      <h2 id="fit-heading" className="flex items-center gap-2 text-xl font-semibold">
        <Accessibility aria-hidden="true" className="size-5 text-brand" />
        Accessibility Fit
      </h2>
      {fit.hasPreferences ? (
        <>
          <p className="mt-3 text-4xl font-bold">
            {fit.hasAnswered ? `${fit.score}%` : "Unknown"}{" "}
            <span className="text-base font-medium text-muted-foreground">Access Fit</span>
          </p>
          {fit.hasAnswered ? (
            <Progress
              value={fit.score}
              className="mt-2"
              aria-label={`Access Fit ${fit.score} percent`}
            />
          ) : null}
          <p className="mt-3 text-sm">{fit.summary}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Rule: unknown needs are excluded from both sides of the percentage. A job is never
            marked down because an employer has not answered yet. Access Fit is separate from your
            skills match and never changes it.
          </p>

          <h3 className="mt-4 text-sm font-semibold">Your preferences this role provides</h3>
          {fit.available.length ? (
            <Rows rows={fit.available} />
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              None of your preferences are listed for this role.
            </p>
          )}

          {fit.missing.length ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">Not available (answered)</h3>
              <Rows rows={fit.missing} />
            </>
          ) : null}

          {fit.unknown.length ? (
            <>
              <h3 className="mt-4 text-sm font-semibold">Unknown — employer has not said</h3>
              <Rows rows={fit.unknown} />
              <p className="mt-2 text-xs text-muted-foreground">
                Unknown is not a “no” and is not counted against this job. Ask the employer from
                your Accessibility Passport.
              </p>
            </>
          ) : null}
        </>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{fit.summary}</p>
      )}

      <h3 className="mt-5 text-sm font-semibold">This role provides</h3>
      {fit.provided.length ? (
        <Rows rows={fit.provided} />
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">No accessibility information provided.</p>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        Accessibility Fit compares only the preferences you chose against employer-provided
        information. It is not a disability score, it never affects your professional match score,
        and it is never shared with employers.
      </p>
    </section>
  );
}
