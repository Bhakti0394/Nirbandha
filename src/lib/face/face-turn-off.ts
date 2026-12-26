import type { FaceStore } from "./face-store";

/**
 * Turn off face sign-in on this device.
 * Revokes the device key on the server, then deletes the face template and key
 * from this browser's storage.
 */
export async function turnOffFaceUnlock({
  store,
  revoke,
}: {
  store: Pick<FaceStore, "get" | "clear">;
  revoke: (deviceKey?: string) => Promise<unknown>;
}): Promise<void> {
  let deviceKey: string | undefined;
  try {
    const template = await store.get();
    deviceKey = template?.deviceKey;
  } catch {
    deviceKey = undefined;
  }
  try {
    await revoke(deviceKey);
  } catch {
    // Even if the network call fails, the local template and key are deleted.
  }
  await store.clear();
}
