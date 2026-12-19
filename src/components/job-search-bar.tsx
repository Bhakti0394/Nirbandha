import { useState } from "react";
import { Mic, MicOff, Search } from "lucide-react";
import { useVoiceSearch, normaliseSpokenQuery } from "@/lib/speech";
import { parseVoiceQuery, type QueryChip } from "@/lib/voice-query";
import type { Filters } from "@/lib/search";

/**
 * The one large search bar on /jobs. It is a pill 56px or taller, with the
 * voice mic and the Find jobs button inside it and a teal focus ring.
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

  return (
    <form
      role="search"
      className="nb-search-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit?.(value);
      }}
    >
      <label htmlFor={id} className={compact ? "sr-only" : "sr-only"}>
        Search for a job
      </label>
      <div className="nb-search-pill flex items-center gap-[8px] rounded-full border border-border bg-card p-1 pl-4 sm:pl-5">
        <Search
          aria-hidden="true"
          className="size-5 shrink-0 text-muted-foreground"
          strokeWidth={1.8}
        />
        <input
          id={id}
          type="search"
          value={value}
          placeholder="Job title, skill, company or city"
          onChange={(e) => onChange(e.target.value)}
          className="h-[48px] min-w-0 flex-1 border-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-none"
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
              ? "border-brand bg-brand text-brand-foreground"
              : "border-border bg-background text-foreground hover:bg-secondary"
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
          className="nb-btn-primary inline-flex h-[48px] shrink-0 items-center gap-[8px] rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="hidden sm:inline">Find jobs</span>
          <span className="sm:hidden">Find</span>
        </button>
      </div>
      <p
        aria-live="polite"
        role="status"
        className={`mt-1.5 text-sm text-muted-foreground ${
          compact ? "hidden" : listening || !supported || status ? "" : "max-sm:sr-only"
        }`}
      >
        {helper}
      </p>
    </form>
  );
}
