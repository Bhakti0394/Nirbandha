import { describe, it, expect } from "vitest";
import { isPublicRoute, requiredRoleForPath } from "@/lib/route-access";

describe("route access", () => {
  it("treats job browsing, home, login and privacy as public", () => {
    for (const path of ["/", "/login", "/privacy", "/jobs", "/jobs/", "/jobs/some-listing"]) {
      expect(isPublicRoute(path), path).toBe(true);
    }
  });

  it("keeps candidate, employer and apply routes behind sign-in", () => {
    for (const path of [
      "/dashboard",
      "/applications",
      "/profile",
      "/employer",
      "/employer/jobs",
      "/apply/job-1",
    ]) {
      expect(isPublicRoute(path), path).toBe(false);
    }
  });

  it("assigns employer routes to the employer portal and the rest to candidates", () => {
    expect(requiredRoleForPath("/employer")).toBe("employer");
    expect(requiredRoleForPath("/employer/jobs")).toBe("employer");
    expect(requiredRoleForPath("/employer/")).toBe("employer");
    expect(requiredRoleForPath("/dashboard")).toBe("candidate");
    expect(requiredRoleForPath("/applications")).toBe("candidate");
    expect(requiredRoleForPath("/apply/job-1")).toBe("candidate");
    expect(requiredRoleForPath("/jobs")).toBe("candidate");
  });
});
