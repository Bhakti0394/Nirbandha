import { useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type {
  AccommodationConfirmationStatus,
  InterviewAccommodationConfirmation,
} from "@/lib/app-state";
import { updateInterviewAccommodations } from "@/lib/jobs.functions";
import type { StoredApplication } from "@/lib/jobs.server";

const STATUS_META: Record<
  AccommodationConfirmationStatus,
  { label: string; className: string; icon: typeof Clock }
> = {
  pending: {
    label: "Pending",
    className: "bg-warning/15 text-warning border-warning/30",
    icon: Clock,
  },
  confirmed: {
    label: "Confirmed (employer statement)",
    className: "bg-success/15 text-success border-success/30",
    icon: CheckCircle2,
  },
  cannot_provide: {
    label: "Cannot provide",
    className: "bg-destructive/10 text-destructive border-destructive/30",
    icon: XCircle,
  },
};

export function AccommodationStatusBadge({ status }: { status: AccommodationConfirmationStatus }) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.className}`}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {meta.label}
    </span>
  );
}

type DraftItem = {
  status: AccommodationConfirmationStatus;
  note: string;
  alternative: string;
};

function buildInitialDrafts(
  accommodations: string[],
  existing?: InterviewAccommodationConfirmation[],
): Record<string, DraftItem> {
  const byItem = new Map((existing ?? []).map((e) => [e.item, e]));
  const drafts: Record<string, DraftItem> = {};
  for (const item of accommodations) {
    const found = byItem.get(item);
    drafts[item] = {
      status: found?.status ?? "pending",
      note: found?.note ?? "",
      alternative: found?.alternative ?? "",
    };
  }
  return drafts;
}

export function EmployerInterviewAccommodations({
  application,
  onUpdated,
}: {
  application: StoredApplication;
  onUpdated: (updated: StoredApplication) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, DraftItem>>(() =>
    buildInitialDrafts(application.accommodations, application.accommodationConfirmations),
  );
  const [saving, setSaving] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  if (
    application.status !== "Interview" ||
    !application.shareAccommodations ||
    application.accommodations.length === 0
  ) {
    return null;
  }

  const setItemField = <K extends keyof DraftItem>(item: string, key: K, value: DraftItem[K]) => {
    setDrafts((prev) => {
      const current = prev[item] ?? { status: "pending" as const, note: "", alternative: "" };
      return { ...prev, [item]: { ...current, [key]: value } };
    });
  };

  const handleSave = async () => {
    for (const item of application.accommodations) {
      const d = drafts[item];
      if (d?.status === "cannot_provide" && !d.note.trim()) {
        const msg = `Please enter a reason for "${item}" before marking it Cannot provide.`;
        toast.error(msg);
        setAnnouncement(msg);
        return;
      }
    }

    setSaving(true);
    setAnnouncement("");
    try {
      const confirmations = application.accommodations.map((item) => {
        const d = drafts[item] ?? { status: "pending" as const, note: "", alternative: "" };
        return {
          item,
          status: d.status,
          ...(d.note.trim() ? { note: d.note.trim() } : {}),
          ...(d.alternative.trim() ? { alternative: d.alternative.trim() } : {}),
        };
      });
      const res = await updateInterviewAccommodations({
        data: { applicationId: application.id, confirmations },
      });
      if (!res.ok) {
        toast.error(res.error);
        setAnnouncement(res.error);
        return;
      }
      onUpdated(res.application);
      toast.success("Interview accommodation statuses saved.");
      setAnnouncement("Interview accommodation statuses saved.");
    } catch {
      toast.error("Could not save accommodation statuses.");
      setAnnouncement("Could not save accommodation statuses.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby={`acc-confirm-${application.id}`}
      className="mt-4 rounded-lg border border-border bg-secondary/40 p-4"
    >
      <h4 id={`acc-confirm-${application.id}`} className="text-sm font-semibold text-foreground">
        Confirm interview accommodations
      </h4>
      <p className="mt-1 text-xs text-muted-foreground">
        Only you and this candidate can see these updates. Pending items do not count as confirmed.
      </p>

      <ul className="mt-3 space-y-3">
        {application.accommodations.map((item, idx) => {
          const d = drafts[item] ?? { status: "pending" as const, note: "", alternative: "" };
          const noteId = `acc-note-${application.id}-${idx}`;
          const altId = `acc-alt-${application.id}-${idx}`;
          return (
            <li key={item} className="rounded-md border border-border bg-card p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-foreground">{item}</span>
                <AccommodationStatusBadge status={d.status} />
              </div>

              <div
                role="group"
                aria-label={`Confirmation status for ${item}`}
                className="flex flex-wrap gap-2"
              >
                {(["pending", "confirmed", "cannot_provide"] as const).map((statusOption) => (
                  <Button
                    key={statusOption}
                    type="button"
                    size="sm"
                    variant={d.status === statusOption ? "default" : "outline"}
                    aria-pressed={d.status === statusOption}
                    className="min-h-9"
                    onClick={() => setItemField(item, "status", statusOption)}
                  >
                    {statusOption === "pending"
                      ? "Pending"
                      : statusOption === "confirmed"
                        ? "Confirm"
                        : "Cannot provide"}
                  </Button>
                ))}
              </div>

              {d.status === "cannot_provide" ? (
                <div className="space-y-2 pt-1">
                  <div>
                    <label htmlFor={noteId} className="block text-xs font-medium text-foreground">
                      Reason (required)
                    </label>
                    <Textarea
                      id={noteId}
                      rows={2}
                      value={d.note}
                      onChange={(e) => setItemField(item, "note", e.target.value)}
                      placeholder="Explain why this cannot be provided for this interview"
                      className="mt-1 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor={altId} className="block text-xs font-medium text-foreground">
                      Alternative arrangement (optional)
                    </label>
                    <Input
                      id={altId}
                      value={d.alternative}
                      onChange={(e) => setItemField(item, "alternative", e.target.value)}
                      placeholder="e.g. Written questions pasted into meeting chat"
                      className="mt-1 text-sm"
                    />
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" className="min-h-10" disabled={saving} onClick={handleSave}>
          {saving ? "Saving…" : "Save accommodation updates"}
        </Button>
        <span role="status" aria-live="polite" className="text-xs text-muted-foreground">
          {announcement}
        </span>
      </div>
    </section>
  );
}

export function CandidateInterviewAccommodations({
  accommodations,
  confirmations,
}: {
  accommodations: string[];
  confirmations?: InterviewAccommodationConfirmation[] | undefined;
}) {
  if (!accommodations.length) return null;

  const byItem = new Map((confirmations ?? []).map((c) => [c.item, c]));

  return (
    <div className="mt-3 rounded-lg border border-border bg-card p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Interview accommodation confirmation
        </h4>
      </div>
      <ul className="space-y-2">
        {accommodations.map((item) => {
          const entry = byItem.get(item);
          const status: AccommodationConfirmationStatus = entry?.status ?? "pending";
          return (
            <li
              key={item}
              className="rounded-md border border-border/80 bg-secondary/20 p-2.5 text-xs space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-foreground">{item}</span>
                <AccommodationStatusBadge status={status} />
              </div>
              {entry?.note ? (
                <p className="text-muted-foreground">
                  <strong className="text-foreground">Employer note:</strong> {entry.note}
                </p>
              ) : null}
              {entry?.alternative ? (
                <p className="text-muted-foreground">
                  <strong className="text-foreground">Alternative offered:</strong>{" "}
                  {entry.alternative}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground">
        Only you and this employer can see these requests. “Confirmed” is the employer's statement.
      </p>
    </div>
  );
}
