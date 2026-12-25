import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { ACCESS_FEATURES, type AccessFeature } from "@/lib/jobs-data";
import { normalisePrefs } from "@/lib/prefs";
import { HOME_NEEDS } from "@/lib/first-run";

/**
 * Short "What helps you work?" picker for the home page. It works without an
 * account and stores the choice on this device. The same saved choice feeds
 * the "Matching your needs" line on /jobs.
 */
export function NeedsFirstRun() {
  const { profile, saveProfile } = useAppState();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<AccessFeature[]>(() =>
    normalisePrefs(profile.accessibilityPreferences).filter((key) => HOME_NEEDS.includes(key)),
  );

  const toggle = (key: AccessFeature) =>
    setSelected((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const saveAndGo = () => {
    const merged = Array.from(
      new Set([...normalisePrefs(profile.accessibilityPreferences), ...selected]),
    );
    saveProfile({ ...profile, accessibilityPreferences: merged });
    void navigate({ to: "/jobs", search: { q: "" } });
  };

  return (
    <section
      id="what-helps"
      aria-labelledby="what-helps-heading"
      className="mx-auto w-full max-w-7xl px-5 pt-8 sm:px-8"
    >
      <div className="nb-card p-5 sm:p-7">
        <h2
          id="what-helps-heading"
          className="font-serif text-2xl font-normal text-foreground sm:text-3xl"
        >
          What helps you work?
        </h2>
        <p className="mt-1 max-w-2xl text-base text-muted-foreground">
          Pick any that apply. Each job then shows green for confirmed, amber for unknown and red
          for not met.
        </p>
        <fieldset className="mt-4">
          <legend className="sr-only">What helps you work?</legend>
          <ul className="flex flex-wrap gap-[8px]">
            {HOME_NEEDS.map((key) => {
              const checked = selected.includes(key);
              return (
                <li key={key}>
                  <label
                    className={`nb-chip inline-flex min-h-[48px] cursor-pointer items-center gap-[8px] rounded-full border px-4 text-base focus-within:ring-2 focus-within:ring-ring ${
                      checked
                        ? "border-brand bg-brand text-brand-foreground font-semibold"
                        : "border-border bg-background text-foreground hover:bg-secondary"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggle(key)}
                    />
                    {checked ? (
                      <Check aria-hidden="true" className="size-4" strokeWidth={2.2} />
                    ) : null}
                    {ACCESS_FEATURES[key]}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
        <div className="mt-4 flex flex-wrap items-center gap-[8px]">
          <button
            type="button"
            onClick={saveAndGo}
            className="nb-btn-primary inline-flex min-h-[48px] items-center rounded-full px-5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {selected.length ? "Save and find jobs" : "Find jobs"}
          </button>
          <p className="text-base text-muted-foreground">
            Saved on this device. Sign up to keep it.
          </p>
        </div>
      </div>
    </section>
  );
}
