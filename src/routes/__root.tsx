import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  redirect,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { AppStateProvider, useAppState } from "../lib/app-state";
import { AuthProvider } from "../lib/auth-context";
import { SiteFooter, SiteHeader } from "../components/site-header";
import { Toaster } from "../components/ui/sonner";
import { PortalGate } from "../components/portal-gate";
import { LiveCaptions } from "../components/live-captions";
import { VoiceAssistantModal } from "../components/voice-assistant-modal";
import { JarvisVoiceHud } from "../components/jarvis-voice-hud";
import { ReadingRuler } from "../components/reading-ruler";
import { HandGestureIndicator } from "../components/hand-gesture-indicator";
import { EyeGazeOverlay } from "../components/eye-gaze-overlay";
import { HandsFreeMenu } from "../components/hands-free-menu";
import { OnboardingGuide } from "../components/onboarding-guide";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { buildPreHydrationVisualScript } from "../lib/visual-settings";
import { isPublicRoute, requiredRoleForPath } from "../lib/route-access";
import { readSession } from "../lib/auth.functions";

const PRE_HYDRATION_VISUAL_SCRIPT = buildPreHydrationVisualScript();

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: async ({ location }) => {
    const path = location.pathname;
    if (isPublicRoute(path)) return;
    try {
      const res = await readSession({ data: {} });
      if (!res?.user) {
        throw redirect({ to: "/login", search: { redirect: path } });
      }
    } catch (error) {
      if (error && typeof error === "object" && "to" in (error as object)) throw error;
      throw redirect({ to: "/login", search: { redirect: path } });
    }
  },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Nirbandha — Work, without barriers." },
      {
        name: "description",
        content:
          "Nirbandha: Work, without barriers. Know before you apply. An Accessibility Passport shows which of your needs each job meets, with source and date, before you apply.",
      },
      { property: "og:title", content: "Nirbandha — Work, without barriers." },
      {
        property: "og:description",
        content:
          "Work, without barriers. Know before you apply. Check the Accessibility Passport, ask the employer, and apply with the accommodations you need.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Nirbandha — Work, without barriers." },
      {
        name: "twitter:description",
        content:
          "Work, without barriers. Know before you apply. Check the Accessibility Passport, ask the employer, and apply with the accommodations you need.",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,400&family=Inter:wght@400;500;600;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply validated saved visual preferences synchronously before the browser paints the page. */}
        <script dangerouslySetInnerHTML={{ __html: PRE_HYDRATION_VISUAL_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function AppShell({
  isPublicPage,
  requiredRole,
}: {
  isPublicPage: boolean;
  requiredRole: ReturnType<typeof requiredRoleForPath>;
}) {
  const { handsFreeEnabled } = useAppState();

  return (
    <div
      className={`flex min-h-dvh flex-col bg-background text-foreground ${
        handsFreeEnabled ? "pb-52 sm:pb-36" : "pb-14"
      }`}
    >
      <SiteHeader />
      <main id="main" className="flex-1 min-w-0">
        {/* The landing page and job browsing are open to everyone; applying and the portals require an account. */}
        {isPublicPage ? (
          <Outlet />
        ) : (
          <PortalGate role={requiredRole}>
            <Outlet />
          </PortalGate>
        )}
      </main>
      <SiteFooter />
      <LiveCaptions />
      <JarvisVoiceHud />
      <VoiceAssistantModal />
      <ReadingRuler />
      <HandGestureIndicator />
      <EyeGazeOverlay />
      <HandsFreeMenu />
      <OnboardingGuide />
      <Toaster />
    </div>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isPublicPage = isPublicRoute(pathname);
  const requiredRole = requiredRoleForPath(pathname);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AppStateProvider>
          <AppShell isPublicPage={isPublicPage} requiredRole={requiredRole} />
        </AppStateProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
