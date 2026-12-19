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
import { normalisePrefs } from "@/lib/prefs";

/**
 * One needs editor for the whole app: the jobs page "Matching your needs"
 * line, the dashboard and the job page Passport all open this same dialog.
 * Choices are stored with the local profile, so they work without an account.
 */
export function NeedsEditorDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { profile, saveProfile } = useAppState();
  const [selected, setSelected] = useState<AccessFeature[]>(
    normalisePrefs(profile.accessibilityPreferences),
  );

  useEffect(() => {
    if (open) setSelected(normalisePrefs(profile.accessibilityPreferences));
  }, [open, profile.accessibilityPreferences]);

  const toggle = (key: AccessFeature) =>
    setSelected((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const save = () => {
    saveProfile({ ...profile, accessibilityPreferences: selected });
    onOpenChange(false);
    toast.success(
      selected.length
        ? `${selected.length} need${selected.length === 1 ? "" : "s"} saved. Each job now shows how well it supports you.`
        : "Access needs cleared.",
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>What do you need to apply and work?</DialogTitle>
          <DialogDescription>
            Choose any that apply. “Unknown” on a job only means the employer has not said yet. It
            is never counted against a job. The skills match score never uses disability. Access
            needs are used only to show you how well each job supports you. They are not shared with
            employers unless you agree when you apply.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {ACCESS_CATEGORIES.map((category) => (
            <fieldset key={category.id} className="rounded-lg border border-border p-3">
              <legend className="px-1 text-base font-semibold">{category.name}</legend>
              <ul className="mt-1 grid gap-[8px] sm:grid-cols-2">
                {category.features.map((key) => (
                  <li key={key} className="flex min-h-[48px] items-center gap-3">
                    <Checkbox
                      id={`need-${key}`}
                      checked={selected.includes(key)}
                      onCheckedChange={() => toggle(key)}
                    />
                    <label htmlFor={`need-${key}`} className="text-base leading-snug">
                      {ACCESS_FEATURES[key]}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-[8px] border-t border-border pt-3">
          <p className="text-base text-muted-foreground">
            {selected.length} selected. Choices stay on this device and can be cleared any time.
          </p>
          <div className="flex gap-[8px]">
            <Button
              type="button"
              variant="ghost"
              className="min-h-[48px]"
              onClick={() => setSelected([])}
            >
              Clear
            </Button>
            <Button type="button" className="min-h-[48px] gap-1.5" onClick={save}>
              <Check aria-hidden="true" className="size-4" />
              Save my needs
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function NeedsPicker({
  compact = false,
  inline = false,
}: {
  compact?: boolean;
  inline?: boolean;
}) {
  const { profile } = useAppState();
  const [open, setOpen] = useState(false);
  const chosen = normalisePrefs(profile.accessibilityPreferences);
  const hasNeeds = chosen.length > 0;

  return (
    <>
      {hasNeeds ? (
        compact ? (
          <div className="flex flex-wrap items-center gap-[8px] rounded-lg border border-border bg-secondary/40 px-3 py-2 text-base">
            <Accessibility aria-hidden="true" className="size-4 text-brand" />
            <span className="font-semibold">Your access needs:</span>
            {chosen.map((key) => (
              <Badge key={key} variant="secondary" className="font-normal">
                {ACCESS_FEATURES[key]}
              </Badge>
            ))}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="ml-auto min-h-[48px] gap-1.5"
              onClick={() => setOpen(true)}
            >
              <Pencil aria-hidden="true" className="size-3.5" />
              Edit needs
            </Button>
          </div>
        ) : null
      ) : inline ? (
        <Button type="button" className="mt-0 min-h-[48px] gap-1.5" onClick={() => setOpen(true)}>
          Choose my needs
        </Button>
      ) : (
        <section
          aria-labelledby="needs-first-heading"
          className="surface-card mt-6 border-brand/40 p-5"
        >
          <h2
            id="needs-first-heading"
            className="flex items-center gap-[8px] text-xl font-semibold"
          >
            <Accessibility aria-hidden="true" className="size-5 text-brand" />
            Start with what you need
          </h2>
          <p className="mt-1 max-w-2xl text-base text-muted-foreground">
            Pick the support you need once — captions, step-free access, written instructions and
            more. Every job is then labelled <strong>met</strong>, <strong>not met</strong> or{" "}
            <strong>unknown</strong>. No account needed.
          </p>
          <Button type="button" className="mt-3 min-h-[48px]" onClick={() => setOpen(true)}>
            Choose my needs
          </Button>
        </section>
      )}

      <NeedsEditorDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
