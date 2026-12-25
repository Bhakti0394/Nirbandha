import { describe, expect, it } from "vitest";
import {
  getExpectedOrigins,
  hasBiometricCredentialsHandler,
  generateBiometricAuthOptionsHandler,
  generateBiometricRegistrationOptionsHandler,
  myBiometricStatusHandler,
} from "../src/lib/webauthn.server";

describe("WebAuthn / Biometrics Authentication", () => {
  it("reports no biometric credentials for non-existent user", async () => {
    const res = await hasBiometricCredentialsHandler({ email: "nonexistent@example.com" });
    expect(res.ok).toBe(true);
    expect(res.hasBiometrics).toBe(false);
  });

  it("fails biometric auth challenge when user or credentials do not exist", async () => {
    const res = await generateBiometricAuthOptionsHandler({
      email: "unknown-user@example.com",
      role: "candidate",
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBeDefined();
  });

  it("rejects biometric registration options when unauthenticated", async () => {
    const res = await generateBiometricRegistrationOptionsHandler();
    expect(res.ok).toBe(false);
    expect(res.error).toContain("signed in");
  });

  it("rejects myBiometricStatus query when unauthenticated", async () => {
    const res = await myBiometricStatusHandler();
    expect(res.ok).toBe(false);
    expect(res.error).toContain("Not signed in");
  });

  it("ignores untrusted origins and restricts localhost to non-production (F6)", () => {
    const prevEnv = process.env["NODE_ENV"];
    const prevOrigin = process.env["WEBAUTHN_ORIGIN"];
    try {
      process.env["NODE_ENV"] = "production";
      process.env["WEBAUTHN_ORIGIN"] = "https://nirbandha.example";
      const origins = getExpectedOrigins("https://evil.attacker");
      expect(origins).toContain("https://nirbandha.example");
      expect(origins).not.toContain("https://evil.attacker");
      expect(origins).not.toContain("http://localhost:8080");
    } finally {
      if (prevEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = prevEnv;
      if (prevOrigin === undefined) delete process.env["WEBAUTHN_ORIGIN"];
      else process.env["WEBAUTHN_ORIGIN"] = prevOrigin;
    }
  });
});
