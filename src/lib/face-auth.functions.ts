import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const deviceKeySchema = z.string().trim().regex(/^[0-9a-f]{64}$/);
const publicKeySchema = z.string().regex(/^[0-9a-f]+$/i).max(512);
export const faceChallenge = createServerFn({ method: "POST" })
  .validator((data) => z.object({ deviceKey: deviceKeySchema }).parse(data))
  .handler(async ({ data }) => {
    const { faceChallengeHandler } = await import("./face-auth.server");
    return faceChallengeHandler(data);
  });

export const faceSignIn = createServerFn({ method: "POST" })
  .validator((data) => z.object({ deviceKey: deviceKeySchema, challenge: z.string().regex(/^[0-9a-f]{64}$/), signature: z.string().regex(/^[0-9a-f]{128}$/i) }).parse(data))
  .handler(async ({ data }) => {
    const { faceSignInHandler } = await import("./face-auth.server");
    return faceSignInHandler(data);
  });

export const faceRegister = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({ fullName: z.string().trim().max(100).optional(), publicKey: publicKeySchema.optional() })
      .default({})
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const { faceRegisterHandler } = await import("./face-auth.server");
    return faceRegisterHandler(data);
  });

export const faceEnrollDevice = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({ token: z.string().optional(), publicKey: publicKeySchema.optional() })
      .default({})
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const { faceEnrollHandler } = await import("./face-auth.server");
    return faceEnrollHandler(data);
  });

export const faceRevokeDevice = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({ deviceKey: z.string().trim().max(200).optional(), token: z.string().optional() })
      .default({})
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const { faceRevokeHandler } = await import("./face-auth.server");
    return faceRevokeHandler(data);
  });

export const faceStatus = createServerFn({ method: "POST" })
  .validator((data: unknown) =>
    z
      .object({ token: z.string().optional() })
      .default({})
      .parse(data ?? {}),
  )
  .handler(async ({ data }) => {
    const { faceStatusHandler } = await import("./face-auth.server");
    return faceStatusHandler(data);
  });

export const addEmailPassword = createServerFn({ method: "POST" })
  .validator((data) =>
    z
      .object({
        email: z.string().trim().email("Enter a valid email address.").max(254),
        password: z.string().min(8, "Use a password with at least 8 characters.").max(128),
        token: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { addEmailPasswordHandler } = await import("./face-auth.server");
    return addEmailPasswordHandler(data);
  });
