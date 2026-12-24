import os from "node:os";
import path from "node:path";

/**
 * Tests must never write to the dev database. Each test file gets its own
 * throw-away SQLite file in the system temp folder.
 */
process.env["ABLEO_AUTH_DB"] = path.join(
  os.tmpdir(),
  `nirbandha-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.sqlite`,
);

/**
 * Node 22.4 and newer define a global `localStorage` and `sessionStorage` that are
 * undefined unless the process starts with --localstorage-file. Vitest copies the
 * Node value into the jsdom environment, so browser tests lose jsdom's Storage.
 * Give the tests a small in-memory Storage when that happens.
 */
function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  } as Storage;
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  if (typeof globalThis[name] === "undefined") {
    Object.defineProperty(globalThis, name, {
      value: memoryStorage(),
      configurable: true,
      writable: true,
    });
  }
}
