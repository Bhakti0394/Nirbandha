/**
 * On-device storage for the face template and the device sign-in key.
 *
 * Both live in IndexedDB in this browser. The server only ever sees the device
 * key hash; the face template is never sent anywhere.
 */

export type FaceTemplate = {
  /** Numeric face template. Not an image. */
  embedding: number[];
  userId?: string | number | undefined;
  /** Random device sign-in key the server issued for this device. */
  deviceKey?: string | undefined;
  /** Non-extractable WebCrypto P-256 private key, structured-cloned by IndexedDB. */
  privateKey?: CryptoKey | undefined;
  createdAt: string;
};

export interface FaceStore {
  get(): Promise<FaceTemplate | null>;
  set(template: FaceTemplate): Promise<void>;
  clear(): Promise<void>;
}

export const FACE_DB_NAME = "nirbandha-face-auth";
export const FACE_DB_STORE = "templates";
export const FACE_RECORD_KEY = "this-device";

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(FACE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(FACE_DB_STORE)) {
        db.createObjectStore(FACE_DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open face storage."));
  });
}

function runRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Face storage request failed."));
  });
}

/** Real IndexedDB store, used in the browser. */
export function createIdbFaceStore(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): FaceStore {
  async function withStore<T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    if (!factory) throw new Error("This browser has no IndexedDB.");
    const db = await openDb(factory);
    try {
      const tx = db.transaction(FACE_DB_STORE, mode);
      const done = new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Face storage failed.')); });
      const [result] = await Promise.all([runRequest(work(tx.objectStore(FACE_DB_STORE))), done]);
      return result;
    } finally {
      db.close();
    }
  }

  return {
    async get() {
      const value = await withStore<FaceTemplate | undefined>("readonly", (store) =>
        store.get(FACE_RECORD_KEY),
      );
      return value ?? null;
    },
    async set(template) {
      await withStore("readwrite", (store) => store.put(template, FACE_RECORD_KEY));
    },
    async clear() {
      await withStore("readwrite", (store) => store.delete(FACE_RECORD_KEY));
    },
  };
}

/** In-memory store for tests and for browsers without IndexedDB. */
export function createMemoryFaceStore(initial: FaceTemplate | null = null): FaceStore & {
  readonly current: FaceTemplate | null;
  readonly clearCount: number;
} {
  let current = initial;
  let clearCount = 0;
  return {
    get current() {
      return current;
    },
    get clearCount() {
      return clearCount;
    },
    async get() {
      return current;
    },
    async set(template) {
      current = template;
    },
    async clear() {
      current = null;
      clearCount += 1;
    },
  };
}

let browserStore: FaceStore | null = null;

/** Shared store for the page: IndexedDB when present, memory fallback otherwise. */
export function getFaceStore(): FaceStore {
  if (!browserStore) {
    browserStore =
      typeof indexedDB !== "undefined" ? createIdbFaceStore(indexedDB) : createMemoryFaceStore();
  }
  return browserStore;
}
