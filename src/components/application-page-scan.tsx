import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { EmployerJob } from "@/lib/jobs.server";
import { scanApplicationPage } from "@/lib/passport.functions";
import type { ScanFinding } from "@/lib/passport.server";

const SEVERITY_STYLE: Record<ScanFinding["severity"], string> = {
  critical: "bg-destructive/10 text-destructive border-destructive/30",
  major: "bg-amber-500/10 text-amber-800 dark:text-amber-200 border-amber-500/30",
  minor: "bg-secondary text-muted-foreground border-border",
};

/**
 * Scans the employer's real application page and lists the failures found in
 * its HTML. The result is evidence, not a claim: when the page cannot be
 * fetched the scan says so instead of guessing.
 */
export function ApplicationPageScan({ job }: { job: EmployerJob }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(job.applicationUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [findings, setFindings] = useState<ScanFinding[] | null>(null);
  const [checked, setChecked] = useState<{
    url: string;
    checkedAt: string;
    incomplete: boolean;
    note: string;
  } | null>(null);

  const run = async () => {
    setBusy(true);
    try {
      const result = await scanApplicationPage({
        data: { jobId: job.id, ...(url.trim() ? { url: url.trim() } : {}) },
      });
      if (result.ok) {
        setFindings(result.findings);
        setChecked({
          url: result.url,
          checkedAt: result.checkedAt,
          incomplete: result.incomplete,
          note: result.note,
        });
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("The scan could not run.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={() => setOpen(true)}
      >
        <ScanSearch aria-hidden="true" className="size-3.5" />
        Scan application page
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ScanSearch aria-hidden="true" className="size-5 text-brand" />
              Basic automated checks of the application page
            </DialogTitle>
            <DialogDescription>
              Fetches the real page for {job.title} once and checks a handful of HTML rules:
              language, title, headings, image alt text, form labels and accessible names. These are
              basic automated checks only. They cannot detect keyboard traps, contrast or most real
              barriers, and passing does not mean the page is accessible.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-64 flex-1">
              <label htmlFor={`scan-url-${job.id}`} className="block text-sm font-medium">
                Application page URL
              </label>
              <Input
                id={`scan-url-${job.id}`}
                type="url"
                className="mt-1"
                placeholder="https://careers.example.com/apply"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
              />
            </div>
            <Button type="button" onClick={run} disabled={busy || !url.trim()}>
              {busy ? "Scanning…" : "Run scan"}
            </Button>
          </div>

          {findings === null ? (
            <p className="text-sm text-muted-foreground">
              No checks yet. The page is fetched once, redirects are re-checked against private
              addresses, and the response is capped at 512 KB. Findings are reported exactly as
              found.
            </p>
          ) : (
            <div>
              <p className="text-sm">
                <strong>{findings.length}</strong> issue{findings.length === 1 ? "" : "s"} found on{" "}
                <span className="break-all">{checked?.url}</span>
                {checked ? ` on ${new Date(checked.checkedAt).toLocaleString()}` : ""}
              </p>
              {checked?.note ? (
                <p
                  className={`mt-2 rounded-lg p-3 text-sm ${
                    checked.incomplete
                      ? "bg-amber-500/10 text-amber-900 dark:text-amber-200"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {checked.note}
                </p>
              ) : null}
              {findings.length === 0 ? (
                <p className="mt-3 rounded-lg bg-success/15 p-3 text-sm text-success">
                  No failures in these basic checks. That does not mean the page is accessible.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {findings.map((finding) => (
                    <li key={finding.id} className="rounded-lg border border-border p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{finding.title}</p>
                        <Badge
                          variant="outline"
                          className={`text-[11px] capitalize ${SEVERITY_STYLE[finding.severity]}`}
                        >
                          {finding.severity}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{finding.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
