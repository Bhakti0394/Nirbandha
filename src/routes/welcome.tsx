import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, Eye, Hand, Keyboard, Mic } from "lucide-react";
import { useAppState } from "@/lib/app-state";
import { useOptionalAuth } from "@/lib/auth-context";
import { ACCESS_FEATURES, type AccessFeature } from "@/lib/jobs-data";
import { normalisePrefs } from "@/lib/prefs";
import {
  FIRST_RUN_KEYS,
  HANDS_FREE_OPEN_EVENT,
  WELCOME_NEEDS,
  storeWelcomeNeeds,
  writeFlag,
} from "@/lib/first-run";

export const Route = createFileRoute("/welcome")({
  head: () => ({
    meta: [
      { title: "Welcome — Nirbandha" },
      { name: "description", content: "Set up what helps you work, then see matched jobs." },
    ],
  }),
  component: WelcomeFlow,
});

type UseMode = "keyboard" | "voice" | "hand" | "eye";

const MODE_CHOICES: {
  id: UseMode;
  title: string;
  body: string;
  icon: typeof Keyboard;
}[] = [
  {
    id: "keyboard",
    title: "Mouse or keyboard",
    body: "The usual way. You can change this later.",
    icon: Keyboard,
  },
  {
    id: "voice",
    title: "Voice",
    body: "Say commands to move around the page.",
    icon: Mic,
  },
  { id: "hand", title: "Hand", body: "Point with one finger, hold to click.", icon: Hand },
  { id: "eye", title: "Eye", body: "Look at a control and hold to click.", icon: Eye },
];

const WORK_MODES = ["Remote", "Hybrid", "On-site"] as const;

function WelcomeFlow() {
  const navigate = useNavigate();
  const { profile, saveProfile } = useAppState();
  const user = useOptionalAuth()?.user;
  const [step, setStep] = useState(0);
  const [needs, setNeeds] = useState<AccessFeature[]>(() =>
    normalisePrefs(profile.accessibilityPreferences),
  );
  const [role, setRole] = useState(profile.careerInterests);
  const [city, setCity] = useState(profile.preferredLocation);
  const [workMode, setWorkMode] = useState<typeof profile.workPreference>(profile.workPreference);
  const [useMode, setUseMode] = useState<UseMode>("keyboard");
  const [menuNotice, setMenuNotice] = useState("");
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  // Move focus to the new heading on each screen, so a screen reader hears it.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  const toggleNeed = (key: AccessFeature) =>
    setNeeds((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );

  const finish = (skipped: boolean) => {
    const chosen = skipped ? [] : needs;
    if (!skipped || chosen.length > 0) {
      storeWelcomeNeeds({
        signedIn: Boolean(user),
        selected: chosen,
        saveProfile: (clean) => saveProfile({ ...profile, accessibilityPreferences: clean }),
      });
    }
    if (!skipped) {
      saveProfile({
        ...profile,
        accessibilityPreferences: normalisePrefs(chosen),
        careerInterests: role.trim(),
        preferredLocation: city.trim(),
        workPreference: workMode,
      });
    }
    writeFlag(FIRST_RUN_KEYS.welcomeDone);
    void navigate({ to: "/jobs", search: { q: "" } });
  };

  const chooseMode = (mode: UseMode) => {
    setUseMode(mode);
    setMenuNotice("");
    if (mode === "keyboard") return;
    // Only open the existing hands-free menu. Never turn a camera or mic on.
    window.dispatchEvent(new Event(HANDS_FREE_OPEN_EVENT));
    setMenuNotice("The hands-free menu is open. Nothing turns on unless you choose it there.");
  };

  return (
    <div className="nb-page-bg min-h-[70vh]">
      <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-base font-semibold text-muted-foreground" data-welcome-progress="true">
            Step {step + 1} of 3
          </p>
          <ol className="flex items-center gap-[8px]" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <li
                key={index}
                className={`h-2 w-8 rounded-full ${index <= step ? "bg-brand" : "bg-border"}`}
              />
            ))}
          </ol>
          <button
            type="button"
            onClick={() => finish(true)}
            className="inline-flex min-h-[48px] items-center rounded-full px-4 text-base font-semibold text-muted-foreground underline hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Skip
          </button>
        </div>

        <div className="nb-card p-5 sm:p-8">
          {step === 0 ? (
            <section aria-labelledby="welcome-needs-heading">
              <h1
                id="welcome-needs-heading"
                ref={headingRef}
                tabIndex={-1}
                className="font-serif text-3xl font-normal text-foreground outline-none sm:text-4xl"
              >
                What helps you work?
              </h1>
              <p className="mt-2 text-base text-muted-foreground">
                Pick any that apply. You can change this later.
              </p>
              <fieldset className="mt-5">
                <legend className="sr-only">What helps you work?</legend>
                <ul className="grid gap-[8px] sm:grid-cols-2">
                  {WELCOME_NEEDS.map((item) => {
                    const checked = needs.includes(item.key);
                    return (
                      <li key={item.key}>
                        <label
                          className={`flex min-h-[48px] cursor-pointer items-start gap-[8px] rounded-2xl border p-3 focus-within:ring-2 focus-within:ring-ring ${
                            checked
                              ? "border-brand bg-brand-soft"
                              : "border-border bg-background hover:bg-secondary"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-1 size-5 accent-current"
                            checked={checked}
                            onChange={() => toggleNeed(item.key)}
                          />
                          <span className="min-w-0">
                            <span className="block text-base font-semibold text-foreground">
                              {item.label}
                            </span>
                            <span className="block text-base text-muted-foreground">
                              {item.example}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <div className="mt-4 flex flex-wrap items-center gap-[8px]">
                <button
                  type="button"
                  onClick={() => {
                    setNeeds([]);
                    setStep(1);
                  }}
                  className="inline-flex min-h-[48px] items-center rounded-full border border-border bg-card px-5 text-base font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Not sure yet
                </button>
                <p className="text-base text-muted-foreground">
                  {needs.length ? `${needs.length} chosen` : "You can skip this and choose later."}
                </p>
              </div>
            </section>
          ) : null}

          {step === 1 ? (
            <section aria-labelledby="welcome-work-heading">
              <h1
                id="welcome-work-heading"
                ref={headingRef}
                tabIndex={-1}
                className="font-serif text-3xl font-normal text-foreground outline-none sm:text-4xl"
              >
                What work are you looking for?
              </h1>
              <p className="mt-2 text-base text-muted-foreground">
                All of this is optional. It helps us show better jobs first.
              </p>
              <div className="mt-5 space-y-4">
                <div>
                  <label
                    htmlFor="welcome-role"
                    className="mb-1 block text-base font-semibold text-foreground"
                  >
                    Role or skill
                  </label>
                  <input
                    id="welcome-role"
                    type="text"
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                    placeholder="For example: data analyst or customer support"
                    className="h-[48px] w-full rounded-full border border-input bg-background px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <div>
                  <label
                    htmlFor="welcome-city"
                    className="mb-1 block text-base font-semibold text-foreground"
                  >
                    City
                  </label>
                  <input
                    id="welcome-city"
                    type="text"
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="For example: Bengaluru"
                    className="h-[48px] w-full rounded-full border border-input bg-background px-4 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
                <fieldset>
                  <legend className="mb-2 text-base font-semibold text-foreground">
                    Work place
                  </legend>
                  <div className="flex flex-wrap gap-[8px]">
                    {WORK_MODES.map((mode) => (
                      <label
                        key={mode}
                        className={`inline-flex min-h-[48px] cursor-pointer items-center gap-[8px] rounded-full border px-4 text-base focus-within:ring-2 focus-within:ring-ring ${
                          workMode === mode
                            ? "border-brand bg-brand font-semibold text-brand-foreground"
                            : "border-border bg-background text-foreground hover:bg-secondary"
                        }`}
                      >
                        <input
                          type="radio"
                          name="welcome-work-mode"
                          className="size-4"
                          checked={workMode === mode}
                          onChange={() => setWorkMode(mode)}
                        />
                        {mode}
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => setWorkMode("")}
                      aria-pressed={workMode === ""}
                      className={`inline-flex min-h-[48px] items-center rounded-full border px-4 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        workMode === ""
                          ? "border-brand bg-brand font-semibold text-brand-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary"
                      }`}
                    >
                      No preference
                    </button>
                  </div>
                </fieldset>
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section aria-labelledby="welcome-mode-heading">
              <h1
                id="welcome-mode-heading"
                ref={headingRef}
                tabIndex={-1}
                className="font-serif text-3xl font-normal text-foreground outline-none sm:text-4xl"
              >
                How do you want to use Nirbandha?
              </h1>
              <p className="mt-2 text-base text-muted-foreground">
                Mouse or keyboard is the default. Pick another only if you want it. You can change
                this later.
              </p>
              <fieldset className="mt-5">
                <legend className="sr-only">How do you want to use Nirbandha?</legend>
                <ul className="grid gap-[8px] sm:grid-cols-2">
                  {MODE_CHOICES.map((choice) => {
                    const Icon = choice.icon;
                    const active = useMode === choice.id;
                    return (
                      <li key={choice.id}>
                        <button
                          type="button"
                          onClick={() => chooseMode(choice.id)}
                          aria-pressed={active}
                          className={`flex min-h-[48px] w-full items-start gap-[8px] rounded-2xl border p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? "border-brand bg-brand-soft"
                              : "border-border bg-background hover:bg-secondary"
                          }`}
                        >
                          <Icon
                            aria-hidden="true"
                            className="mt-0.5 size-5 shrink-0 text-brand-ink"
                            strokeWidth={1.8}
                          />
                          <span className="min-w-0">
                            <span className="flex items-center gap-[8px] text-base font-semibold text-foreground">
                              {choice.title}
                              {active ? (
                                <Check aria-hidden="true" className="size-4" strokeWidth={2.2} />
                              ) : null}
                            </span>
                            <span className="block text-base text-muted-foreground">
                              {choice.body}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              {menuNotice ? (
                <p role="status" className="mt-3 text-base text-foreground">
                  {menuNotice}
                </p>
              ) : null}
              <p className="mt-3 text-base text-muted-foreground">
                Camera and microphone stay off until you turn them on in the menu.
              </p>
            </section>
          ) : null}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-[8px] border-t border-border pt-4">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex min-h-[48px] items-center gap-[8px] rounded-full border border-border bg-card px-5 text-base font-semibold text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.8} />
                Back
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => (step < 2 ? setStep(step + 1) : finish(false))}
              className="nb-btn-primary inline-flex min-h-[48px] items-center gap-[8px] rounded-full px-6 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {step < 2 ? "Next" : "Show my matched jobs"}
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <p className="mt-4 text-center text-base text-muted-foreground">
          <Link to="/jobs" search={{ q: "" }} className="underline hover:text-foreground">
            Go to jobs without finishing setup
          </Link>
        </p>
      </div>
    </div>
  );
}
