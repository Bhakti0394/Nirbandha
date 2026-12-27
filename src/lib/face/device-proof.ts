const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");

/** The private key is non-extractable. This is browser-bound, not hardware attested. */
export async function createDeviceProofKey() {
  if (!globalThis.crypto?.subtle) throw new Error("Secure device authentication is not supported in this browser.");
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"]);
  const publicKey = hex(await crypto.subtle.exportKey("spki", pair.publicKey));
  return { publicKey, privateKey: pair.privateKey };
}
export async function signDeviceChallenge(privateKey: CryptoKey, challenge: string) {
  if (!/^[0-9a-f]{64}$/.test(challenge) || privateKey.extractable || privateKey.algorithm.name !== "ECDSA") throw new Error("Invalid device proof.");
  return hex(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode("nirbandha-face-v2:" + challenge)));
}
