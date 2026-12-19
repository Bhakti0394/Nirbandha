import { useState } from "react";
import { Mic, MicOff, Search } from "lucide-react";
import { useVoiceSearch, normaliseSpokenQuery } from "@/lib/speech";
import { parseVoiceQuery, type QueryChip } from "@/lib/voice-query";
import type { Filters } from "@/lib/search";

/**
 * The one large white pill search bar in the Jobs hero band. It is 64px tall,
 * with a leading search icon, the voice mic (existing behaviour only) and a
 * mint "Find jobs" button inside the pill.
 */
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
  /** Hide the visible helper line so the surrounding band can stay short. */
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

  const micState = !supported ? "not supported" : listening ? "listening" : "off";
  const micLabel = !supported
    ? "Voice search is not supported in this browser"
    : listening
      ? "Stop voice search. Microphone is listening."
      : "Search jobs with your voice";

  const helper = listening
    ? "Listening. Say something like: remote data analyst jobs."
    : status ||
      (supported
        ? "Tip: use the mic to say a role, place or work mode."
        : "Voice search is not supported in this browser. Type your search instead.");
  const showHelper = !compact && (listening || status.length > 0);

  return (
    <form
      role="search"
      className="nb-search-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(value);
      }}
    >
      <label htmlFor={id} className="sr-only">
        Search for a job
      </label>
      <div className="nb-search-pill flex min-h-[64px] items-center gap-[8px] rounded-full border border-border bg-pill p-1.5 pl-4 text-pill-foreground sm:pl-5">
        <Search
          aria-hidden="true"
          className="size-5 shrink-0 text-pill-muted"
          strokeWidth={1.8}
        />
        <input
          id={id}
          type="search"
          value={value}
          placeholder="Job title, skill, company or city"
          onChange={(e) => onChange(e.target.value)}
          className="h-[48px] min-w-0 flex-1 border-0 bg-transparent text-base text-pill-foreground outline-none placeholder:text-pill-muted focus-visible:outline-none"
        />
        <button
          type="button"
          aria-pressed={listening}
          aria-disabled={!supported}
          aria-label={`${micLabel}. Voice search: ${micState}.`}
          title={micLabel}
          onClick={() => {
            if (!supported) {
              setStatus("Voice search is not supported in this browser. Type your search instead.");
              return;
            }
            if (listening) stop();
            else start();
          }}
          className={`inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            listening
              ? "border-band bg-band text-band-foreground"
              : "border-border bg-pill text-pill-foreground hover:bg-secondary"
          } ${supported ? "" : "opacity-70"}`}
        >
          {listening ? (
            <MicOff aria-hidden="true" className="size-5" strokeWidth={1.8} />
          ) : (
            <Mic aria-hidden="true" className="size-5" strokeWidth={1.8} />
          )}
        </button>
        <button
          type="submit"
          className="inline-flex h-[48px] shrink-0 items-center gap-[8px] rounded-full bg-band-accent px-4 text-base font-semibold text-band transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5"
        >
          Find jobs
        </button>
      </div>
      <p
        aria-live="polite"
        role="status"
        className={`mt-2 text-sm text-band-muted ${showHelper ? "" : "sr-only"}`}
      >
        {helper}
      </p>
    </form>
  );
}
