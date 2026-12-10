import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Accessibility, ArrowRight, CheckCircle2, Settings2, ShieldCheck } from "lucide-react";
import { JobCard } from "@/components/job-card";
import { useAppState } from "@/lib/app-state";
import { rankJobs } from "@/lib/matching";
import { NextStepCard } from "@/components/next-step-card";
import { prefLabels } from "@/lib/accessibility";
import { AccessibilitySheetTrigger } from "@/components/accessibility-toolbar";
import { PortalGate } from "@/components/portal-gate";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Nirbandha" },
      {
        name: "description",
        content: "Your accessible job dashboard. Where ability meets opportunity.",
      },
    ],
  }),
  component: () => (
    <PortalGate role="candidate">
      <Dashboard />
    </PortalGate>
  ),
});

function Dashboard() {
  const { savedJobs, applications, profile, allJobs, findJob } = useAppState();

  const rankedJobs = useMemo(() => rankJobs(profile, allJobs, 25), [profile, allJobs]);
  const roleCards = rankedJobs.slice(0, 5);

  const accessPrefs = profile.accessibilityPreferences || [];
  const hasAccessNeeds = accessPrefs.length > 0;
  const configuredNeeds = accessPrefs.filter(
    (p) => !p.startsWith("self_") && !p.startsWith("custom:"),
  );
  const configuredLabels = prefLabels(configuredNeeds);

  const savedRoleList = savedJobs
    .map((id) => findJob(id))
    .filter((job): job is NonNullable<typeof job> => Boolean(job));

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-10">
      {/* Welcome */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-normal text-foreground sm:text-4xl">
            Welcome{profile.name ? `, ${profile.name.split(" ")[0]}` : ""}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Here is your next step and roles that fit your access needs.
          </p>
        </div>
        <AccessibilitySheetTrigger />
      </header>

      {/* Access needs */}
      <section
        aria-labelledby="access-needs-heading"
        className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="access-needs-heading"
            className="flex items-center gap-2 font-serif text-base font-normal text-foreground"
          >
            <Accessibility
              className="size-4 text-stone-700 dark:text-stone-300"
              aria-hidden="true"
            />
            Your access needs
          </h2>
          <Link
            to="/profile"
            className="text-xs font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
          >
            Edit
          </Link>
        </div>

        {hasAccessNeeds ? (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {configuredLabels.slice(0, 6).map((label) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-1 rounded-full border border-[#191716]/20 bg-[#E8F7F4] px-3 py-1 text-xs font-medium text-stone-900 dark:bg-stone-800 dark:text-stone-100"
                >
                  <CheckCircle2 className="size-3 text-[#3D8B6E]" aria-hidden="true" />
                  {label}
                </span>
              ))}
              {configuredLabels.length > 6 && (
                <span className="inline-flex items-center rounded-full border border-border bg-secondary px-2.5 py-1 text-xs text-stone-600">
                  +{configuredLabels.length - 6} more
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-stone-500">
              Used only to calculate how well a role fits you.
            </p>
          </div>
        ) : (
          <div className="mt-3">
            <p className="text-xs text-stone-500">
              No access needs set yet. Add them to see how well each role fits you.
            </p>
            <Link
              to="/profile"
              className="mt-3 inline-block rounded-full border border-[#191716] bg-[#7BD3C2] px-4 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1px_0px_#141817]"
            >
              Set access needs
            </Link>
          </div>
        )}

        <div className="mt-4 flex items-center gap-2 border-t border-border pt-3 text-[11px] text-stone-500">
          <ShieldCheck className="size-3.5 shrink-0 text-[#3D8B6E]" aria-hidden="true" />
          <span>Private by default — never shared without your permission.</span>
        </div>
      </section>

      {/* Next step */}
      <div className="mt-6">
        <NextStepCard
          profile={profile}
          jobs={allJobs}
          applications={applications}
          savedJobs={savedJobs}
        />
      </div>

      {/* Recommended roles */}
      <section aria-labelledby="jobs-heading" className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="jobs-heading" className="font-serif text-2xl font-normal text-foreground">
            Roles that fit you
          </h2>
          <Link
            to="/jobs"
            search={{ q: "" }}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand underline"
          >
            View all jobs
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-4 space-y-4">
          {roleCards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
              <p className="font-serif text-lg text-foreground">No roles to show yet</p>
              <p className="mt-1 text-xs text-stone-500">
                Add skills to your profile to get matches.
              </p>
            </div>
          ) : (
            roleCards.map(({ job }) => <JobCard key={job.id} job={job} />)
          )}
        </div>
      </section>

      {/* Applications + Saved */}
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="applications-heading"
          className="rounded-2xl border border-border bg-card p-6 shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
        >
          <div className="flex items-center justify-between">
            <h2
              id="applications-heading"
              className="font-serif text-base font-normal text-foreground"
            >
              Recent applications
            </h2>
            <Link
              to="/applications"
              className="text-xs font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
            >
              View all ({applications.length})
            </Link>
          </div>

          {applications.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">
              No applications yet. When you apply, you can track progress here.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {applications.slice(0, 4).map((a) => {
                const job = findJob(a.jobId);
                const title = job?.title ?? a.jobTitle;
                const company = job?.company ?? a.company;
                if (!title || !company) return null;
                return (
                  <li key={a.jobId} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {job ? (
                          <Link
                            to="/jobs/$jobId"
                            params={{ jobId: job.id }}
                            className="font-serif text-xs font-semibold text-foreground hover:underline"
                          >
                            {title}
                          </Link>
                        ) : (
                          <span className="font-serif text-xs font-semibold text-foreground">
                            {title}
                          </span>
                        )}
                        <p className="text-[11px] text-stone-500">{company}</p>
                      </div>
                      <span className="whitespace-nowrap rounded-full border border-stone-300 bg-secondary px-2.5 py-0.5 text-[10px] font-medium text-foreground dark:border-stone-700">
                        {a.status}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="saved-heading"
          className="rounded-2xl border border-border bg-card p-6 shadow-[0_2px_8px_rgba(0,0,0,0.02)]"
        >
          <div className="flex items-center justify-between">
            <h2 id="saved-heading" className="font-serif text-base font-normal text-foreground">
              Saved jobs
            </h2>
            <Link
              to="/saved"
              className="text-xs font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
            >
              View all ({savedJobs.length})
            </Link>
          </div>

          {savedRoleList.length === 0 ? (
            <p className="mt-3 text-xs text-stone-500">
              Nothing saved yet. Save a role to compare it later.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {savedRoleList.slice(0, 4).map((job) => (
                <li key={job.id} className="py-2.5 first:pt-0 last:pb-0">
                  <Link
                    to="/jobs/$jobId"
                    params={{ jobId: job.id }}
                    className="font-serif text-xs font-semibold text-foreground hover:underline"
                  >
                    {job.title}
                  </Link>
                  <p className="text-[11px] text-stone-500">{job.company}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* One accessibility settings entry point */}
      <div className="mt-8">
        <Link
          to="/profile"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 underline hover:text-foreground dark:text-stone-400"
        >
          <Settings2 className="size-4" aria-hidden="true" />
          Accessibility settings
        </Link>
      </div>
    </div>
  );
}
