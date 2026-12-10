import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Sun,
  Moon,
  Accessibility,
  Building2,
  User,
  Menu,
  FileText,
  Sparkles,
  Briefcase,
  Bookmark,
  Compass,
  LogOut,
  ChevronDown,
} from "lucide-react";
import { AccessibilitySheetTrigger } from "./accessibility-toolbar";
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
  { to: "/resume-match", label: "Resume Match" },
  { to: "/career-gps", label: "Career GPS" },
  { to: "/saved", label: "Saved" },
] as const;

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function SiteHeader() {
  const { savedJobs, theme, highContrast, toggleTheme, fontSize, dyslexiaFont, lineSpacing } =
    useAppState();
  const { user, isLoading, logout } = useAuth();
  const isVisualDark = theme === "dark" || highContrast;

  const rowRef = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const requiredRowWidthRef = useRef(0);
  const [navCollapsed, setNavCollapsed] = useState(false);

  const measureHeader = useCallback(() => {
    const row = rowRef.current;
    const brand = brandRef.current;
    const nav = navRef.current;
    const actions = actionsRef.current;
    if (!row || !brand || !actions) return;

    const available = row.clientWidth;
    if (available <= 0) return;

    if (nav && nav.offsetParent !== null) {
      const needed = brand.offsetWidth + nav.scrollWidth + actions.offsetWidth + 32;
      requiredRowWidthRef.current = needed;
      if (needed > available || row.scrollWidth > available + 1) {
        setNavCollapsed(true);
      }
      return;
    }

    if (requiredRowWidthRef.current > 0 && available >= requiredRowWidthRef.current + 32) {
      setNavCollapsed(false);
    }
  }, []);

  useEffect(() => {
    requiredRowWidthRef.current = 0;
    setNavCollapsed(false);
  }, [fontSize, dyslexiaFont, lineSpacing, user?.id, savedJobs.length]);

  useIsomorphicLayoutEffect(() => {
    measureHeader();
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const row = rowRef.current;
    let observer: ResizeObserver | undefined;
    if (row && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => measureHeader());
      observer.observe(row);
    }
    window.addEventListener("resize", measureHeader);
    document.fonts?.ready?.then(() => measureHeader()).catch(() => undefined);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measureHeader);
    };
  }, [measureHeader]);

  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-brand"
      >
        Skip to main content
      </a>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background/90 backdrop-blur-md transition-colors">
        <div
          ref={rowRef}
          className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap sm:gap-4 sm:px-6 lg:px-8"
        >
          {/* Left: Brand Identity */}
          <div ref={brandRef} className="flex items-center gap-4 min-w-0 shrink-0">
            <Link
              to="/"
              className="flex items-center gap-3 group min-w-0"
              aria-label="Ableo home: Where Ability Meets Opportunity"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-foreground/80 bg-foreground text-background text-sm font-serif font-bold transition-transform group-hover:scale-105 shadow-xs">
                Ab
              </span>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-serif text-xl font-bold tracking-tight text-foreground leading-none">
                    Ableo
                  </span>
                  <span
                    className={
                      navCollapsed
                        ? "hidden"
                        : "hidden 2xl:inline-block rounded-full bg-[#7BD3C2]/30 px-2 py-0.5 text-[10px] font-semibold text-foreground border border-[#7BD3C2]/50"
                    }
                  >
                    Disability-First
                  </span>
                </div>
                <span
                  className={
                    navCollapsed
                      ? "hidden"
                      : "hidden 2xl:inline-block text-[11px] text-muted-foreground font-sans leading-none mt-1.5 truncate"
                  }
                >
                  Where Ability Meets Opportunity
                </span>
              </div>
            </Link>
          </div>

          {/* Center: Desktop Navigation Bar (collapses into drawer button whenever it cannot fit) */}
          <nav
            ref={navRef}
            aria-label="Main navigation"
            className={
              navCollapsed
                ? "hidden"
                : "hidden lg:flex min-w-0 flex-1 items-center justify-center gap-1"
            }
          >
            {PRIMARY_NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="whitespace-nowrap shrink-0 rounded-full px-3 py-2 text-[13px] font-medium leading-none text-muted-foreground transition-all hover:text-foreground hover:bg-secondary/80"
                activeOptions={{ exact: true }}
                activeProps={{
                  className:
                    "text-foreground font-semibold bg-secondary border border-border/70 shadow-xs",
                }}
              >
                {item.label}
                {item.to === "/saved" && savedJobs.length > 0 && (
                  <span className="ml-1.5 rounded-full bg-[#7BD3C2] text-[#141817] px-1.5 py-0.2 text-[10px] font-bold border border-foreground/30">
                    {savedJobs.length}
                  </span>
                )}
              </Link>
            ))}
          </nav>

          {/* Right: Actions, Accessibility, & User Menu */}
          <div
            ref={actionsRef}
            className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2 lg:pl-2"
          >
            {/* Quick A11y Suite Trigger */}
            <AccessibilitySheetTrigger />

            {/* Post a Job Shortcut for Employers */}
            <Link
              to="/employer"
              className={
                navCollapsed
                  ? "hidden"
                  : "hidden lg:inline-flex h-9 items-center gap-1.5 rounded-full border border-foreground/70 bg-card px-3 text-[13px] font-semibold leading-none text-foreground shadow-[1px_1.5px_0px_rgba(20,24,23,0.25)] transition-all hover:bg-secondary hover:-translate-y-0.5 whitespace-nowrap shrink-0"
              }
              title="Employer Portal & Job Posting"
            >
              <Building2 className="size-4 text-muted-foreground" aria-hidden="true" />
              <span>Post a job</span>
            </Link>

            {/* Quick Privacy / Help Guide */}
            <Link
              to="/privacy"
              className="hidden sm:flex size-9 items-center justify-center rounded-full border border-border text-[13px] font-serif font-bold text-foreground transition-colors hover:bg-secondary shrink-0"
              title="Accessibility & Privacy Guide"
              aria-label="Accessibility & Privacy Guide"
            >
              ?
            </Link>

            {/* Dark/Light Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex size-9 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:bg-secondary shrink-0"
              aria-label={isVisualDark ? "Switch to light mode" : "Switch to dark mode"}
              title={isVisualDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isVisualDark ? (
                <Sun className="size-4 text-amber-400" />
              ) : (
                <Moon className="size-4 text-foreground" />
              )}
            </button>

            {/* User Profile Dropdown or Sign In */}
            {!isLoading &&
              (user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex h-9 items-center gap-2 rounded-full border border-foreground/80 bg-secondary/80 pl-1.5 pr-3 text-[13px] font-semibold text-foreground transition-all hover:bg-secondary hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-brand whitespace-nowrap shrink-0"
                      aria-label="User account menu"
                    >
                      <span className="flex size-6 items-center justify-center rounded-full bg-[#7BD3C2] text-[#141817] font-serif font-bold text-[11px] shadow-xs">
                        {user.fullName ? user.fullName.charAt(0).toUpperCase() : "U"}
                      </span>
                      <span className="max-w-[90px] sm:max-w-[120px] truncate">
                        {user.fullName ? user.fullName.split(" ")[0] : "Account"}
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
                      <DropdownMenuItem asChild>
                        <Link
                          to="/career-gps"
                          className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                        >
                          <Compass className="size-3.5 text-muted-foreground" />
                          <span>Career GPS &amp; AI Coach</span>
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link
                          to="/resume-builder"
                          className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                        >
                          <FileText className="size-3.5 text-muted-foreground" />
                          <span>Guided Resume Builder</span>
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link
                          to="/resume-match"
                          className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg cursor-pointer"
                        >
                          <Sparkles className="size-3.5 text-muted-foreground" />
                          <span>Resume Matcher</span>
                        </Link>
                      </DropdownMenuItem>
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
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    to="/login"
                    className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-secondary whitespace-nowrap"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/jobs"
                    className="hidden sm:inline-flex rounded-full border border-[#191716] bg-[#7BD3C2] px-3.5 py-1.5 text-xs font-semibold text-[#141817] shadow-[1px_1.5px_0px_#141817] hover:bg-[#6ec2b1] whitespace-nowrap"
                  >
                    Find Jobs
                  </Link>
                </div>
              ))}

            {/* Adaptive / Mobile Navigation Drawer Trigger */}
            <div className={navCollapsed ? "shrink-0" : "lg:hidden shrink-0"}>
              <Sheet>
                <SheetTrigger asChild>
                  <button
                    type="button"
                    className="flex size-9 items-center justify-center rounded-full border border-border text-foreground hover:bg-secondary"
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
                      <span className="flex size-7 items-center justify-center rounded-full bg-foreground text-background text-xs font-serif font-bold">
                        Ab
                      </span>
                      Ableo Navigation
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

                    {PRIMARY_NAV.map((item) => (
                      <SheetClose asChild key={item.to}>
                        <Link
                          to={item.to}
                          className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground hover:bg-secondary transition-colors"
                        >
                          <span>{item.label}</span>
                          {item.to === "/saved" && savedJobs.length > 0 && (
                            <span className="rounded-full bg-[#7BD3C2] text-[#141817] px-1.5 py-0.2 text-[10px] font-bold">
                              {savedJobs.length}
                            </span>
                          )}
                        </Link>
                      </SheetClose>
                    ))}

                    <div className="my-2 border-t border-border pt-2 flex flex-col gap-1.5">
                      <SheetClose asChild>
                        <Link
                          to="/employer"
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-foreground hover:bg-secondary"
                        >
                          <Building2 className="size-4 text-muted-foreground" />
                          For Employers / Post a job
                        </Link>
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
                            Sign in to Ableo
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
      <div className="mx-auto max-w-7xl px-4 py-6 text-sm text-muted-foreground">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Accessibility className="size-4 text-brand" />
              <span className="font-display text-base font-bold text-foreground">Ableo</span>
              <span className="text-xs text-muted-foreground">
                — The Disability-First Job Platform
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground max-w-xl">
              Built for People with Disabilities (PwD). XIE – CSI Student Chapter • Repo Forge •
              Team Arka! (Atharva Chaudhari, Allan Fernandes, Saanvi Chamoli, Bhakti Nimaj). Problem
              Statement #3: Accessible Job Application Assistant.
            </p>
          </div>
          <div className="text-xs text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
            <span>♿ WCAG 2.2 AA</span>
            <span>🔊 Multi-Modal Accessible</span>
            <span>🔒 Zero Disability Data Inferred</span>
            <span>🧠 Neurodivergent-Friendly</span>
            <Link to="/privacy" hash="rights" className="text-brand hover:underline font-medium">
              🇮🇳 India RPwD Rights Guide
            </Link>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs border-t border-border/50 pt-3 text-muted-foreground">
          <span className="font-semibold text-foreground">Disability Resources & Portals:</span>
          <Link to="/privacy" hash="rights" className="hover:text-foreground underline">
            RPwD Act 2016 Basics
          </Link>
          <a
            href="https://www.swavlambancard.gov.in"
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-foreground underline"
          >
            UDID Swavlamban Card
          </a>
          <a
            href="https://ncpedp.org"
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-foreground underline"
          >
            NCPEDP (Employment Advocacy)
          </a>
          <a
            href="https://nhfdc.nic.in"
            target="_blank"
            rel="noreferrer noopener"
            className="hover:text-foreground underline"
          >
            NHFDC (Skill Loans & Aids)
          </a>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Ableo is designed for blind users, Deaf users, wheelchair users, neurodivergent people,
          and anyone with a disability. Accommodation details are employer-provided. We never infer
          disability, never add accommodation claims without consent, and all disability information
          stays private by default. Information on legal rights is general and does not constitute
          formal legal advice.
        </p>
      </div>
    </footer>
  );
}
