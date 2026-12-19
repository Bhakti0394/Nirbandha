import { useState } from "react";
import { Mic, MicOff, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useVoiceSearch, normaliseSpokenQuery } from "@/lib/speech";
import { parseVoiceQuery, type QueryChip } from "@/lib/voice-query";
import type { Filters } from "@/lib/search";

export function JobSearchBar({
  value,
  onChange,
  onSubmit,
  onVoiceParse,
  id = "job-search",
  compact = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: (v: string) => void;
  /** When provided, spoken queries become structured filters instead of plain text. */
  onVoiceParse?: (result: { filters: Filters; chips: QueryChip[]; heard: string }) => void;
  id?: string;
  /** Hide the visible label and hint so a surrounding card can stay short. */
  compact?: boolean;
}) {
  const [status, setStatus] = useState("");
  const { supported, listening, start, stop } = useVoiceSearch((text) => {
    if (onVoiceParse) {
      const parsed = parseVoiceQuery(text);
      const labels = parsed.chips.map((c) => c.label).join(", ");
      setStatus(`Heard: ${text}. Searching for ${labels || "all jobs"}.`);
      onChange(parsed.filters.q);
      onVoiceParse({ ...parsed, heard: text });
      return;
    }
    const cleaned = normaliseSpokenQuery(text);
    setStatus(`Heard: ${text}. Searching for ${cleaned}.`);
    onChange(cleaned);
    onSubmit?.(cleaned);
  });

  const micLabel = !supported
    ? "Voice search is not supported in this browser"
    : listening
      ? "Stop voice search"
      : "Search jobs with your voice";

  return (
    <form
      role="search"
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(value);
      }}
    >
      <div>
        <label
          htmlFor={id}
          className={compact ? "sr-only" : "mb-1.5 block text-base font-medium text-foreground"}
        >
          Search for a job
        </label>
        <div className="flex flex-wrap gap-[8px] sm:flex-nowrap">
          <Input
            id={id}
            type="search"
            value={value}
            placeholder="Job title, skill, company or city"
            onChange={(e) => onChange(e.target.value)}
            className="h-[48px] min-w-0 flex-1 text-base"
          />
          <Button
            type="button"
            variant={listening ? "default" : "outline"}
            className="h-[48px] w-[48px] shrink-0 p-0"
            aria-pressed={listening}
            aria-label={micLabel}
            title={micLabel}
            disabled={!supported}
            onClick={() => (listening ? stop() : start())}
          >
            {listening ? (
              <MicOff aria-hidden="true" className="size-5" />
            ) : (
              <Mic aria-hidden="true" className="size-5" />
            )}
          </Button>
          <Button type="submit" className="h-[48px] shrink-0 gap-[8px] px-5 text-base">
            <Search aria-hidden="true" className="size-5" />
            Find jobs
          </Button>
        </div>
      </div>
      <p aria-live="polite" className="text-base text-muted-foreground">
        {listening
          ? "Listening. Say something like: remote data analyst jobs."
          : status ||
            (supported
              ? "Tip: use the mic to say a role, place or work mode."
              : "Voice search is not supported in this browser. Type your search instead.")}
      </p>
    </form>
  );
}
