import { useEffect, useState } from "react";
import { Accessibility, Check, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppState } from "@/lib/app-state";
import { ACCESS_CATEGORIES, ACCESS_FEATURES, type AccessFeature } from "@/lib/jobs-data";

/**
 * First-run Accessibility Passport picker.
 *
 * It lives on the job list so a new or signed-out visitor can state their needs
 * before anything else. Choices are stored with the local profile, so they work
 * without an account and can be changed or cleared at any time.
 */
export function NeedsPicker({
  compact = false,
  inline = false,
}: {
  compact?: boolean;
  inline?: boolean;
}) {
  const { profile, saveProfile } = useAppState();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<AccessFeature[]>(
    profile.accessibilityPreferences as AccessFeature[],
  );

  useEffect(() => {
    if (open) setSelected(profile.accessibilityPreferences as AccessFeature[]);
  }, [open, profile.accessibilityPreferences]);

  const chosen = profile.accessibilityPreferences as AccessFeature[];
  const hasNeeds = chosen.length > 0;

  const toggle = (key: AccessFeature) =>
    setSelected((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const save = () => {
    saveProfile({ ...profile, accessibilityPreferences: selected });
    setOpen(false);
    toast.success(
      selected.length
        ? `${selected.length} need${selected.length === 1 ? "" : "s"} saved. Jobs are now labelled and sorted for you.`
        : "Access needs cleared.",
    );
  };

  const labelFor = (key: AccessFeature) => ACCESS_FEATURES[key];

  return (
    <>
      {hasNeeds ? (
        compact ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-sm">
            <Accessibility aria-hidden="true" className="size-4 text-brand" />
            <span className="font-semibold">Your access needs:</span>
            {chosen.map((key) => (
              <Badge key={key} variant="secondary" className="font-normal">
                {labelFor(key)}
              </Badge>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto gap-1.5"
              onClick={() => setOpen(true)}
            >
              <Pencil aria-hidden="true" className="size-3.5" />
              Edit needs
            </Button>
          </div>
        ) : null
      ) : inline ? (
        <Button type="button" className="mt-0 gap-1.5" onClick={() => setOpen(true)}>
          Choose my needs
        </Button>
      ) : (
        <section
          aria-labelledby="needs-first-heading"
          className="surface-card mt-6 border-brand/40 p-5"
        >
          <h2 id="needs-first-heading" className="flex items-center gap-2 text-xl font-semibold">
            <Accessibility aria-hidden="true" className="size-5 text-brand" />
            Start with what you need
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Pick the support you need once — captions, step-free access, written instructions and
            more. Every job is then labelled <strong>met</strong>, <strong>not met</strong> or{" "}
            <strong>unknown</strong>, and the list is sorted for you. No account needed.
          </p>
          <Button type="button" className="mt-3" onClick={() => setOpen(true)}>
            Choose my needs
          </Button>
        </section>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>What do you need to apply and work?</DialogTitle>
            <DialogDescription>
              Choose any that apply. “Unknown” on a job only means the employer has not said yet —
              it is never counted against a job.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {ACCESS_CATEGORIES.map((category) => (
              <fieldset key={category.id} className="rounded-lg border border-border p-3">
                <legend className="px-1 text-sm font-semibold">{category.name}</legend>
                <ul className="mt-1 grid gap-2 sm:grid-cols-2">
                  {category.features.map((key) => (
                    <li key={key} className="flex items-start gap-2">
                      <Checkbox
                        id={`need-${key}`}
                        checked={selected.includes(key)}
                        onCheckedChange={() => toggle(key)}
                      />
                      <label htmlFor={`need-${key}`} className="text-sm leading-tight">
                        {ACCESS_FEATURES[key]}
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <p className="text-xs text-muted-foreground">
              {selected.length} selected. Choices stay on this device and can be cleared any time.
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setSelected([])}>
                Clear
              </Button>
              <Button type="button" className="gap-1.5" onClick={save}>
                <Check aria-hidden="true" className="size-4" />
                Save my needs
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
