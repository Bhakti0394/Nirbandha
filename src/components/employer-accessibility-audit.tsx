import { useState, type RefObject } from "react";
import { ShieldCheck, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  jobAccessAttribution,
  jobListingSource,
  type Job,
  type AccessFeature,
  type InclusionFeature,
} from "@/lib/jobs-data";

interface Props {
  job: Job;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
}

type AuditItem = {
  id: string;
  category: "Perceivable" | "Operable" | "Understandable" | "Workplace & Interview";
  wcagCriterion: string;
  title: string;
  description: string;
  status: "listed" | "not_specified";
  recommendation?: string;
};

export function EmployerAccessibilityAuditModal({
  job,
  open,
  onOpenChange,
  returnFocusRef,
}: Props) {
  const [selectedFilter, setSelectedFilter] = useState<string>("All");

  const hasAccess = (key: AccessFeature) => job.access.includes(key);
  const hasInclusion = (key: InclusionFeature) => job.inclusion.includes(key);

  const auditItems: AuditItem[] = [
    {
      id: "wcag-1",
      category: "Perceivable",
      wcagCriterion: "WCAG 1.1.1 / 1.4.3",
      title: "Screen reader support",
      description: "Check whether the application and assessments work with your screen reader.",
      status: hasAccess("screen_reader") ? "listed" : "not_specified",
      recommendation:
        "Ensure all test assessments provide text alternatives and ARIA-compliant form fields.",
    },
    {
      id: "wcag-2",
      category: "Operable",
      wcagCriterion: "WCAG 2.1.1 / 2.4.7",
      title: "Keyboard navigation",
      description:
        "Check which parts of the application and assessments can be completed with a keyboard.",
      status: hasAccess("keyboard_friendly") ? "listed" : "not_specified",
      recommendation:
        "Verify all modal dialogs trap focus correctly and dismiss cleanly with Escape key.",
    },
    {
      id: "wcag-3",
      category: "Perceivable",
      wcagCriterion: "WCAG 1.2.2 / 1.2.4",
      title: "Captioned meetings",
      description: "Ask whether captions are available during interviews and workplace meetings.",
      status: hasAccess("captioned_meetings") ? "listed" : "not_specified",
      recommendation:
        "Provide pre-meeting tech checks to ensure candidate caption preferences are configured.",
    },
    {
      id: "wcag-4",
      category: "Workplace & Interview",
      wcagCriterion: "RPwD Act 2016 / Section 20",
      title: "Accessible interview process",
      description: "Ask about interview format and which accommodations are available.",
      status: hasAccess("accessible_interview") ? "listed" : "not_specified",
      recommendation:
        "Send interview format and question themes 24 hours in advance upon candidate request.",
    },
    {
      id: "wcag-5",
      category: "Operable",
      wcagCriterion: "Physical / Built Environment",
      title: "Accessible workplace",
      description: "Ask about accessibility at the specific work location.",
      status: hasAccess("accessible_workplace") ? "listed" : "not_specified",
      recommendation: "Ask about step-free access and accessible facilities.",
    },
    {
      id: "wcag-6",
      category: "Understandable",
      wcagCriterion: "WCAG 3.3.1 / 3.3.2",
      title: "Accessible application",
      description: "Ask about accessible forms, time limits, and alternative formats.",
      status: hasAccess("accessible_application") ? "listed" : "not_specified",
    },
    {
      id: "wcag-7",
      category: "Workplace & Interview",
      wcagCriterion: "Inclusive Employment",
      title: "Equal opportunity or LGBTQ+ inclusion policy",
      description: "Check which inclusion policies the listing describes.",
      status:
        hasInclusion("equal_opportunity") || hasInclusion("lgbtq_policy")
          ? "listed"
          : "not_specified",
    },
  ];

  const listedCount = auditItems.filter((item) => item.status === "listed").length;

  const visibleItems =
    selectedFilter === "All" ? auditItems : auditItems.filter((i) => i.category === selectedFilter);

  const copyReport = () => {
    const text = [
      `LISTING ACCESSIBILITY CHECKLIST: ${job.title} at ${job.company}`,
      `Items listed: ${listedCount} of ${auditItems.length}`,
      `${jobListingSource(job)}. ${jobAccessAttribution(job)}`,
      `Work Mode: ${job.workMode}`,
      "",
      "--- CHECKLIST ---",
      ...auditItems.map(
        (i) =>
          `[${i.status.replace("_", " ").toUpperCase()}] ${i.title} (${i.wcagCriterion}): ${i.description}`,
      ),
    ].join("\n");
    navigator.clipboard.writeText(text);
    toast.success("Accessibility checklist copied to clipboard.");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-2xl max-h-[85vh] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          if (returnFocusRef?.current) {
            event.preventDefault();
            returnFocusRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-5">
            <DialogTitle className="flex items-center gap-2 text-xl font-bold">
              <ShieldCheck className="size-5 text-brand" />
              Listing accessibility checklist
            </DialogTitle>
            <Badge variant="secondary">
              {listedCount} of {auditItems.length} listed
            </Badge>
          </div>
          <DialogDescription>
            Accessibility and inclusion information listed for <strong>{job.title}</strong> at{" "}
            <strong>{job.company}</strong>.
          </DialogDescription>
        </DialogHeader>

        <p className="rounded-xl border border-brand/30 bg-brand-soft/30 p-4 text-sm text-muted-foreground">
          {jobListingSource(job)}. {jobAccessAttribution(job)} This checklist summarizes listing
          information. Use it to identify what to confirm with the employer.
        </p>

        {/* Category Filters */}
        <div className="flex flex-wrap gap-1.5 pt-1">
          {["All", "Perceivable", "Operable", "Understandable", "Workplace & Interview"].map(
            (cat) => (
              <Button
                key={cat}
                type="button"
                size="sm"
                variant={selectedFilter === cat ? "default" : "outline"}
                className="h-7 text-xs"
                aria-pressed={selectedFilter === cat}
                onClick={() => setSelectedFilter(cat)}
              >
                {cat}
              </Button>
            ),
          )}
        </div>

        {/* Audit Checklist Items */}
        <ul className="space-y-2.5 pt-1" aria-label="Accessibility checklist items">
          {visibleItems.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-border bg-card p-3 text-xs space-y-1.5 hover:border-brand/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-mono text-muted-foreground uppercase">
                    {item.wcagCriterion} &bull; {item.category}
                  </span>
                  <h4 className="font-semibold text-foreground text-sm flex items-center gap-1.5">
                    {item.title}
                  </h4>
                </div>
                <Badge
                  variant={item.status === "listed" ? "secondary" : "outline"}
                  className="capitalize text-[11px] shrink-0"
                >
                  {item.status.replace("_", " ")}
                </Badge>
              </div>
              <p className="text-muted-foreground leading-relaxed">{item.description}</p>
              {item.recommendation && (
                <p className="text-[11px] text-brand/90 font-medium bg-brand-soft/40 rounded px-2 py-1">
                  <strong>Guidance: </strong>
                  {item.recommendation}
                </p>
              )}
            </li>
          ))}
        </ul>

        {/* Footer actions */}
        <div className="flex items-center justify-between border-t border-border pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={copyReport}
          >
            <Copy className="size-3.5" />
            Copy checklist
          </Button>
          <Button
            type="button"
            size="sm"
            className="text-xs bg-brand text-brand-foreground"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
