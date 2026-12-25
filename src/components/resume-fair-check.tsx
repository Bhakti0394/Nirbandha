import { useEffect, useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Profile } from "@/lib/app-state";
import {
  DISABILITY_NOTE,
  FAIR_CHECK_CLEAN,
  findBiasDetails,
  type BiasFinding,
} from "@/lib/resume-bias-check";

const DEBOUNCE_MS = 350;

export type ResumeFairCheckProps = {
  profile: Profile;
  onRemove: (finding: BiasFinding) => void;
};

export function ResumeFairCheck({ profile, onRemove }: ResumeFairCheckProps) {
  const [checked, setChecked] = useState(profile);
  const [kept, setKept] = useState<string[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => setChecked(profile), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [profile]);

  const findings = useMemo(() => findBiasDetails(checked), [checked]);
  const visible = findings.filter((finding) => !kept.includes(finding.id));

  return (
    <section
      aria-label="Fair resume check"
      data-fair-check="true"
      className="rounded-[28px] border border-border bg-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-semibold">Fair resume check</h2>
        <Badge variant="outline">Runs on this device</Badge>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Checks for details that can invite bias. Nothing is stored or sent anywhere.
      </p>

      <div aria-live="polite" className="mt-4" data-fair-results="true">
        {visible.length === 0 ? (
          <p
            data-fair-clean="true"
            className="flex items-start gap-2 rounded-2xl bg-success/10 p-4 text-sm font-medium text-foreground"
          >
            <ShieldCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
            <span>{FAIR_CHECK_CLEAN}</span>
          </p>
        ) : (
          <ul className="space-y-3">
            {visible.map((finding) => (
              <li
                key={finding.id}
                data-fair-finding={finding.category}
                className="rounded-2xl border border-warning/50 bg-warning/10 p-4"
              >
                <p className="font-semibold text-foreground">{finding.label}</p>
                <p className="mt-1 text-sm text-foreground">
                  Found: <span className="font-medium">“{finding.match}”</span>
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{finding.reason}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onRemove(finding)}
                    className="inline-flex min-h-12 items-center rounded-2xl border border-destructive/60 bg-background px-4 text-sm font-semibold text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Remove
                  </button>
                  <button
                    type="button"
                    onClick={() => setKept((previous) => [...previous, finding.id])}
                    className="inline-flex min-h-12 items-center rounded-2xl border border-border bg-background px-4 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Keep it
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">{DISABILITY_NOTE}</p>
    </section>
  );
}
