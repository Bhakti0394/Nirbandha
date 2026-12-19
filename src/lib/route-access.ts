export type PortalRole = "candidate" | "employer";

const PUBLIC_EXACT_ROUTES = new Set(["/", "/login", "/privacy", "/welcome"]);

/** Drop trailing slashes so "/jobs/" behaves like "/jobs". */
function normalisePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) return pathname.replace(/\/+$/, "");
  return pathname;
}

/**
 * Routes that render without an account.
 *
 * Job browsing is public on purpose: candidates must be able to read what an
 * employer states about accessibility before they decide to sign in and apply.
 * Applying stays behind candidate sign-in (see `requiredRoleForPath`).
 */
export function isPublicRoute(pathname: string): boolean {
  const path = normalisePath(pathname);
  if (PUBLIC_EXACT_ROUTES.has(path)) return true;
  return path === "/jobs" || path.startsWith("/jobs/");
}

/** Which portal a protected route belongs to. */
export function requiredRoleForPath(pathname: string): PortalRole {
  return normalisePath(pathname).startsWith("/employer") ? "employer" : "candidate";
}
