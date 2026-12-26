import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Accessibility,
  Building2,
  User,
  Menu,
  FileText,
  Sparkles,
  Briefcase,
  Bookmark,
  LogOut,
  ChevronDown,
  HelpCircle,
} from "lucide-react";
import { AccessibilitySheetTrigger } from "./work-for-me-panel";
import { HowItWorksButton } from "./how-it-works";
import { GUIDE_OPEN_EVENT } from "./onboarding-guide";
import { ACCESSIBILITY_OPEN_EVENT } from "@/lib/voice/events";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuGroup,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";

const PRIMARY_NAV = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/jobs", label: "Jobs" },
  { to: "/applications", label: "Applications" },
  { to: "/saved", label: "Saved" },
  { to: "/resume-builder", label: "Resume" },
  { to: "/employer", label: "Employer" },
] as const;

const EMPLOYER_NAV = [
  { to: "/employer", label: "Overview" },
  { to: "/employer/post", label: "Post a job" },
  { to: "/employer/jobs", label: "My jobs" },
  { to: "/employer/questions", label: "Questions" },
] as const;

/** The logo arch: the doorway shape used across the home dashboard. */
export function NirbandhaLogo({ className = "size-8 sm:size-9" }: { className?: string }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center transition-transform group-hover:scale-105 ${className}`}
    >
      <svg viewBox="0 0 48 48" className="size-full" aria-hidden="true">
        <defs>
          <linearGradient id="nb-logo-arch" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--home-logo-from)" />
            <stop offset="1" stopColor="var(--home-logo-to)" />
          </linearGradient>
        </defs>
        <rect width="48" height="48" rx="14" fill="url(#nb-logo-arch)" />
        <path
          d="M14 35V22a10 10 0 0 1 20 0v13"
          fill="none"
          stroke="var(--home-logo-mark)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="24" cy="29.5" r="3.4" fill="var(--home-hero-warm)" />
      </svg>
    </span>
  );
}

export function SiteHeader() {
  const { savedJobs, theme, setTheme, highContrast, setHighContrast } = useAppState();
  const { user, isLoading, logout } = useAuth();
  const isEmployer = user?.role === "employer" || (user?.isAdmin ?? false);
  const accountInitial = user?.fullName ? user.fullName.charAt(0).toUpperCase() : "U";
  const accountName =
    user && isEmployer
      ? user.companyName || user.fullName || "Account"
      : user?.fullName
        ? user.fullName.split(" ")[0]
        : "Account";
  const navItems = isEmployer ? EMPLOYER_NAV : PRIMARY_NAV;
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [openQuestions, setOpenQuestions] = useState(0);

  // Open question count for the employer header badge. Refreshes while the tab
  // is visible and on window focus, like the other live loop views.
  useEffect(() => {
    if (!isEmployer) {
      setOpenQuestions(0);
      return;
    }
    let active = true;
    const load = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      try {
        const { getOpenQuestionCount } = await import("@/lib/loop.functions");
        const result = await getOpenQuestionCount({ data: {} });
        if (active && result?.ok) setOpenQuestions(result.count);
      } catch {
        // keep the last known count
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    const onFocus = () => void load();
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [isEmployer, user?.id]);
  const themeChoices = [
    {
      id: "light",
      label: "Light",
      active: theme === "light" && !highContrast,
      apply: () => {
        setHighContrast(false);
        setTheme("light");
      },
    },
    {
      id: "dark",
      label: "Dark",
      active: theme === "dark" && !highContrast,
      apply: () => {
        setHighContrast(false);
        setTheme("dark");
      },
    },
  ];

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-brand"
      >
        Skip to main content
      </a>
      <header
        data-site-header="true"
        className="sticky top-0 z-40 w-full border-b border-border bg-background/90 backdrop-blur-md transition-colors"
      >
        <div className="mx-auto flex min-h-16 max-w-[1400px] flex-wrap items-center justify-between gap-x-2 gap-y-2 px-3 py-2 sm:gap-4 sm:px-6 sm:py-2.5 lg:px-8">
          {/* Left: Brand Identity */}
          <div className="flex min-w-0 shrink-0 items-center gap-3 sm:gap-4">
            <Link
              to="/"
              className="flex items-center gap-2 group min-w-0 sm:gap-3"
              aria-label="Nirbandha home: Work, without barriers."
            >
              <NirbandhaLogo />
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-serif text-xl font-bold tracking-tight text-foreground leading-none sm:text-2xl">
                    Nirbandha
                  </span>
                  <span className="hidden 2xl:inline-block rounded-full bg-[#7BD3C2]/30 px-2 py-0.5 text-[10px] font-semibold text-foreground border border-[#7BD3C2]/50">
                    Disability-First
                  </span>
                </div>
                <span className="hidden 2xl:inline-block text-[11px] text-muted-foreground font-sans leading-none mt-1.5 truncate">
                  Work, without barriers.
                </span>
              </div>
            </Link>
          </div>

          {/* Center: Desktop Navigation Bar (wraps to its own row when space is tight) */}
          <nav
            aria-label="Main navigation"
            className="hidden lg:flex min-w-max flex-1 flex-wrap items-center justify-center gap-0.5"
          >
            {navItems.map((item) => {
              const active = pathname === item.to || (item.to === "/dashboard" && pathname === "/");
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  data-tour={item.to}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[48px] shrink-0 items-center whitespace-nowrap rounded-full px-3 text-sm leading-none transition-all ${
                    active
                      ? "bg-foreground font-semibold text-background shadow-xs"
                      : "font-medium text-muted-foreground hover:bg-secondary/80 hover:text-foreground"
                  }`}
                  activeOptions={{ exact: true }}
                >
                  {item.label}
                  {item.to === "/saved" && savedJobs.length > 0 && (
                    <span className="ml-1.5 rounded-full bg-[#7BD3C2] text-[#141817] px-1.5 py-0.2 text-[10px] font-bold border border-foreground/30">
                      {savedJobs.length}
                    </span>
                  )}
                  {item.to === "/employer/questions" && openQuestions > 0 && (
                    <span
                      data-open-question-badge="true"
                      className="ml-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full bg-warning px-1.5 py-0.5 text-[11px] font-bold leading-none text-foreground"
                    >
                      {openQuestions}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Actions, Accessibility, & User Menu */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2 lg:pl-2">
            {/* How it works: the 4-step story in one short panel */}
            <HowItWorksButton />

            {/* Quick A11y Suite Trigger */}
            <span data-tour="accessibility" className="inline-flex shrink-0 rounded-full">
              <AccessibilitySheetTrigger />
            </span>

            {/* Post a Job Shortcut for Employers */}
            <Link
              to="/employer"
              className="hidden 2xl:inline-flex h-9 items-center gap-1.5 rounded-full border border-foreground/70 bg-card px-2.5 text-[13px] font-semibold leading-none text-foreground shadow-[1px_1.5px_0px_rgba(20,24,23,0.25)] transition-all hover:bg-secondary hover:-translate-y-0.5 whitespace-nowrap shrink-0"
              title="Employer Portal & Job Posting"
            >
              <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>Post a job</span>
            </Link>

            {/* Colour theme choices */}
            <div
              role="group"
              aria-label="Colour theme"
              className="hidden items-center gap-0.5 sm:flex shrink-0"
            >
              {themeChoices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={choice.apply}
                  aria-pressed={choice.active}
                  className={`inline-flex min-h-[48px] items-center rounded-full px-3 text-sm font-medium leading-none transition-colors whitespace-nowrap ${
                    choice.active
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  }`}
                >
                  {choice.label}
                </button>
              ))}
            </div>

            {/* User Profile Dropdown or Sign In */}
            {!isLoading &&
              (user ? (
                <>
                  <span
                    data-role-tag="true"
                    className="hidden shrink-0 items-center rounded-full border border-brand/40 bg-brand-soft px-2.5 py-2 text-[10px] font-bold uppercase tracking-[0.12em] leading-none text-brand-ink sm:inline-flex"
                  >
                    {user.role === "employer" ? "Employer" : user.isAdmin ? "Admin" : "Job seeker"}
                  </span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="flex h-[48px] items-center gap-2 rounded-full border border-foreground/80 bg-secondary/80 pl-1.5 pr-3 text-sm font-semibold text-foreground transition-all hover:bg-secondary hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-brand whitespace-nowrap shrink-0"
                        aria-label={`Account menu: ${accountInitial}${accountName}`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex size-6 items-center justify-center rounded-full bg-[#7BD3C2] text-[#141817] font-serif font-bold text-[11px] shadow-xs"
                        >
                          {accountInitial}
                        </span>
                        <span className="max-w-[90px] sm:max-w-[120px] truncate">
                          {accountName}
                        </span>
                        <ChevronDown className="size-3 text-muted-foreground" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className="w-56 p-1.5 bg-card border border-border shadow-lg rounded-xl"
                    >
                      <DropdownMenuLabel className="px-2 py-1.5 font-normal">
                        <p className="text-xs font-bold text-foreground leading-tight truncate">
                          {user.fullName}
                        </p>
                        <p className="text-[11px] text-muted-foreground truncate">{user.email}</p>
                        <span className="mt-1.5 inline-block rounded-full bg-[#7BD3C2]/20 border border-[#7BD3C2]/50 px-2 py-0.5 text-[10px] font-semibold text-foreground">
                          {user.isAdmin
                            ? "Admin"
                            : user.role === "employer"
                              ? "Employer"
                              : "Candidate"}
                        </span>
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuGroup>
                        <DropdownMenuItem asChild>
                          <Link
                            to="/profile"
                            className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                          >
                            <User className="size-3.5 text-muted-foreground" />
                            <span>Profile &amp; Resume</span>
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link
                            to="/applications"
                            className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                          >
                            <Briefcase className="size-3.5 text-muted-foreground" />
                            <span>My Applications</span>
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem asChild>
                          <Link
                            to="/saved"
                            className="flex items-center justify-between px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                          >
                            <span className="flex items-center gap-2">
                              <Bookmark className="size-3.5 text-muted-foreground" />
                              <span>Saved Roles</span>
                            </span>
                            {savedJobs.length > 0 && (
                              <span className="rounded-full bg-[#7BD3C2] text-[#141817] px-1.5 text-[10px] font-bold">
                                {savedJobs.length}
                              </span>
                            )}
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer">
                            <FileText className="size-3.5 text-muted-foreground" />
                            <span>Resume</span>
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="w-52 p-1.5 bg-card border border-border shadow-lg rounded-xl">
                            <DropdownMenuItem asChild>
                              <Link
                                to="/resume-builder"
                                className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                              >
                                <FileText className="size-3.5 text-muted-foreground" />
                                <span>Build a resume</span>
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link
                                to="/resume-match"
                                className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                              >
                                <Sparkles className="size-3.5 text-muted-foreground" />
                                <span>Match a resume</span>
                              </Link>
                            </DropdownMenuItem>
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuItem asChild>
                        <Link
                          to="/employer"
                          className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                        >
                          <Building2 className="size-3.5 text-muted-foreground" />
                          <span>Employer Portal</span>
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link
                          to="/privacy"
                          className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                        >
                          <FileText className="size-3.5 text-muted-foreground" />
                          <span>Accessibility &amp; Privacy</span>
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator className="my-1" />
                      <DropdownMenuItem
                        onClick={logout}
                        className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg text-destructive cursor-pointer hover:bg-destructive/10"
                      >
                        <LogOut className="size-3.5" />
                        <span>Sign out</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    to="/login"
                    className="hidden min-h-[48px] items-center rounded-full border border-border px-4 text-sm font-semibold text-foreground hover:bg-secondary whitespace-nowrap sm:inline-flex"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/jobs"
                    className="nb-btn-primary hidden min-h-[48px] items-center rounded-full px-4 text-sm font-semibold whitespace-nowrap sm:inline-flex"
                  >
                    Find Jobs
                  </Link>
                </div>
              ))}

            {/* Adaptive / Mobile Navigation Drawer Trigger */}
            <div className="shrink-0 lg:hidden">
              <Sheet>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="flex size-[48px] items-center justify-center rounded-full border border-border text-foreground hover:bg-secondary"
                    aria-label="Open Navigation Menu"
                  >
                    <Menu className="size-4" />
                  </button>
                </SheetTrigger>
                <SheetContent
                  side="right"
                  className="w-[min(20rem,calc(100vw-1rem))] max-w-full overflow-y-auto p-5 bg-background"
                >
                  <SheetHeader className="text-left border-b border-border pb-3">
                    <SheetTitle className="font-serif text-lg font-bold flex items-center gap-2">
                      <span className="flex size-7 items-center justify-center rounded-[8px] bg-[#7BD3C2] text-[#101C19]">
                        <Accessibility className="size-4" aria-hidden="true" />
                      </span>
                      Nirbandha Navigation
                    </SheetTitle>
                  </SheetHeader>

                  <nav className="mt-4 flex flex-col gap-1.5" aria-label="Mobile Navigation">
                    {user && (
                      <SheetClose asChild>
                        <Link
                          to="/profile"
                          className="flex items-center gap-2.5 rounded-xl border border-brand/40 bg-brand-soft/40 p-3 text-sm font-semibold text-foreground hover:bg-brand-soft transition-colors mb-2"
                        >
                          <span className="flex size-8 items-center justify-center rounded-full bg-[#7BD3C2] text-[#141817] font-serif font-bold text-xs">
                            {user.fullName.charAt(0).toUpperCase()}
                          </span>
                          <div className="truncate">
                            <span className="block font-medium truncate">{user.fullName}</span>
                            <span className="text-[11px] text-muted-foreground block truncate">
                              Edit profile &amp; accommodations
                            </span>
                          </div>
                        </Link>
                      </SheetClose>
                    )}

                    <SheetClose asChild>
                      <Link
                        to="/"
                        className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground hover:bg-secondary transition-colors"
                      >
                        Home
                      </Link>
                    </SheetClose>

                    {navItems.map((item) => (
                      <SheetClose asChild key={item.to}>
                        <Link
                          to={item.to}
                          className="flex min-h-[48px] items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground hover:bg-secondary transition-colors"
                        >
                          <span>{item.label}</span>
                          {item.to === "/saved" && savedJobs.length > 0 && (
                            <span className="rounded-full bg-[#7BD3C2] text-[#141817] px-1.5 py-0.2 text-[10px] font-bold">
                              {savedJobs.length}
                            </span>
                          )}
                          {item.to === "/employer/questions" && openQuestions > 0 && (
                            <span className="rounded-full bg-warning px-1.5 py-0.2 text-[10px] font-bold text-foreground">
                              {openQuestions}
                            </span>
                          )}
                        </Link>
                      </SheetClose>
                    ))}

                    <div className="my-2 border-t border-border pt-2 flex flex-col gap-1.5">
                      <SheetClose asChild>
                        <button
                          type="button"
                          onClick={() => window.dispatchEvent(new Event(GUIDE_OPEN_EVENT))}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-foreground hover:bg-secondary"
                        >
                          <HelpCircle className="size-4 text-muted-foreground" />
                          Start the guided tour
                        </button>
                      </SheetClose>
                      <SheetClose asChild>
                        <Link
                          to="/privacy"
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-secondary"
                        >
                          <FileText className="size-4 text-muted-foreground" />
                          Accessibility &amp; Privacy Guide
                        </Link>
                      </SheetClose>

                      {user ? (
                        <button
                          type="button"
                          onClick={logout}
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 text-left mt-2"
                        >
                          <LogOut className="size-4" />
                          Sign out
                        </button>
                      ) : (
                        <SheetClose asChild>
                          <Link
                            to="/login"
                            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-secondary mt-2"
                          >
                            Sign in to Nirbandha
                          </Link>
                        </SheetClose>
                      )}
                    </div>
                  </nav>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </header>
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-10 border-t border-border bg-secondary/40">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-4 px-4 py-6 text-sm sm:px-6 md:flex-row md:justify-between lg:px-8">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex size-8 items-center justify-center rounded-full border border-foreground/80 bg-foreground font-serif text-xs font-bold text-background"
          >
            Nb
          </span>
          <span className="font-display text-base font-bold text-foreground">Nirbandha</span>
          <span className="text-xs text-muted-foreground">— Work, without barriers.</span>
        </div>

        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center justify-center gap-x-1 gap-y-2 text-xs font-medium"
        >
          <Link
            to="/jobs"
            className="rounded-md px-2 py-1 text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            Jobs
          </Link>
          <Link
            to="/privacy"
            className="rounded-md px-2 py-1 text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            Privacy
          </Link>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event(ACCESSIBILITY_OPEN_EVENT))}
            className="rounded-md px-2 py-1 text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            Accessibility settings
          </button>
        </nav>

        <p className="text-xs text-muted-foreground">© 2026 Nirbandha</p>
      </div>
    </footer>
  );
}
