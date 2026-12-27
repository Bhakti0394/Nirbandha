import { describe, it, expect } from "vitest";
import { createMemoryFaceStore, type FaceTemplate } from "../src/lib/face/face-store";
import { readDeviceAttempts, writeDeviceAttempts, clearFaceAttemptsForAccount, faceAttemptKey, lockoutMessage } from "../src/lib/face/face-attempts";
const now = Date.parse("2026-01-01T12:00:00Z");
const template = (id: string, createdAt = new Date(now - 60_000).toISOString()): FaceTemplate => ({ userId: id, createdAt, embedding: [1, 0], deviceKey: id });
function storage() {
  const data = new Map<string,string>();
  return {getItem: (k:string) => data.get(k) ?? null, setItem:(k:string,v:string)=>{data.set(k,v)}, removeItem:(k:string)=>{data.delete(k)}};
}
describe("face unlock cooldown", () => {
  it("isolates a retry pause to one enrollment", () => {
    const store=storage(), one=template("1"), two=template("2");
    writeDeviceAttempts(store, one, {failures:3, until:now+300_000});
    expect(readDeviceAttempts(store, one, now).failures).toBe(3);
    expect(readDeviceAttempts(store,two,now).failures).toBe(0);
    expect(readDeviceAttempts(store,template("1",new Date(now).toISOString()),now).failures).toBe(0);
    expect(readDeviceAttempts(store,one,now+300_001).failures).toBe(0);
  });
  it("recovers only the authenticated account after password login",async()=>{
    const store=storage(), one=template("1"), faceStore=createMemoryFaceStore(one);
    writeDeviceAttempts(store,one,{failures:3,until:now+300_000});
    expect(await clearFaceAttemptsForAccount("2",faceStore,store)).toBe(false);
    expect(readDeviceAttempts(store,one,now).failures).toBe(3);
    expect(await clearFaceAttemptsForAccount("1",faceStore,store)).toBe(true);
    expect(readDeviceAttempts(store,one,now).failures).toBe(0);
  });
  it("migrates a legacy pause only when the enrollment was created before it",()=>{
    const store=storage(), old=template("1",new Date(now-900_000).toISOString());
    store.setItem("nirbandha:face-attempts",JSON.stringify({failures:3,until:now+300_000}));
    expect(readDeviceAttempts(store,old,now).failures).toBe(3);
    const freshStore=storage(), fresh=template("1",new Date(now).toISOString());
    freshStore.setItem("nirbandha:face-attempts",JSON.stringify({failures:3,until:now+300_000}));
    expect(readDeviceAttempts(freshStore,fresh,now).failures).toBe(0);
    expect(faceAttemptKey(old)===faceAttemptKey(fresh)).toBe(false);
    expect(lockoutMessage(now+60_000,now)).toBe("Face unlock is temporarily paused. Try again in 1 minute, or sign in with email.");
  });
});
