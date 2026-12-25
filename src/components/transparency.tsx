import { CircleDashed, Building2 } from "lucide-react";
import type { Job } from "@/lib/jobs-data";
import {
  TRANSPARENCY_HELP,
  TRANSPARENCY_LABEL,
  accessTransparency,
  inclusionTransparency,
  transparencyCounts,
  type TransparencyRow,
} from "@/lib/accessibility";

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
