import { describe, expect, it } from "vitest";
import { sendEmail } from "@/lib/mailer.server";

describe("Transactional Mailer (F19)", () => {
  it("fails in production when RESEND_API_KEY is not configured", async () => {
    const prevEnv = process.env["NODE_ENV"];
    const prevKey = process.env["RESEND_API_KEY"];
    try {
      process.env["NODE_ENV"] = "production";
      delete process.env["RESEND_API_KEY"];
      const res = await sendEmail({
        to: "user@example.com",
        subject: "Test",
        html: "<p>Test</p>",
        text: "Test",
      });
      expect(res.sent).toBe(false);
      expect(res.provider).toBe("none");
      expect(res.error).toBeDefined();
    } finally {
      if (prevEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = prevEnv;
      if (prevKey !== undefined) process.env["RESEND_API_KEY"] = prevKey;
    }
  });

  it("uses server console fallback in non-production when RESEND_API_KEY is unset", async () => {
    const prevEnv = process.env["NODE_ENV"];
    const prevKey = process.env["RESEND_API_KEY"];
    try {
      process.env["NODE_ENV"] = "test";
      delete process.env["RESEND_API_KEY"];
      const res = await sendEmail({
        to: "user@example.com",
        subject: "Test",
        html: "<p>Test</p>",
        text: "Test",
      });
      expect(res.sent).toBe(true);
      expect(res.provider).toBe("server-console-fallback");
    } finally {
      if (prevEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = prevEnv;
      if (prevKey !== undefined) process.env["RESEND_API_KEY"] = prevKey;
    }
  });
});
