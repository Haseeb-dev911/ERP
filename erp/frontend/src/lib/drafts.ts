/**
 * Unfinished forms, kept in this browser only (IndexedDB), encrypted with a key that cannot be
 * exported, and dropped after seven days. That keeps CNIC, bank and salary figures out of plain
 * sight on the device; it does not protect against script running inside the app itself.
 */
const TTL = 7 * 24 * 60 * 60 * 1000;

export interface Draft { savedAt: number; base: string; data: unknown }
interface Sealed { savedAt: number; iv: Uint8Array<ArrayBuffer>; bytes: ArrayBuffer }

let opening: Promise<IDBDatabase> | null = null;
const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

function database() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("erp-drafts", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts");
      request.result.createObjectStore("keys");
    };
    request.onsuccess = () => {
      resolve(request.result);
      void purge(request.result);
    };
    request.onerror = () => reject(request.error);
  }));
}

const store = (db: IDBDatabase, name: "drafts" | "keys", mode: IDBTransactionMode = "readonly") => db.transaction(name, mode).objectStore(name);

async function purge(db: IDBDatabase) {
  const cursor = store(db, "drafts", "readwrite").openCursor();
  cursor.onsuccess = () => {
    const row = cursor.result;
    if (!row) return;
    if (Date.now() - (row.value as Sealed).savedAt > TTL) row.delete();
    row.continue();
  };
}

async function secret(db: IDBDatabase) {
  const found = await done<CryptoKey | undefined>(store(db, "keys").get("aes"));
  if (found) return found;
  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  // `add` loses to a key another tab stored first; read back whichever won.
  await done(store(db, "keys", "readwrite").add(made, "aes")).catch(() => {});
  return (await done<CryptoKey>(store(db, "keys").get("aes")))!;
}

// Writes and removals apply in the order they were asked for.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>) => {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
};

/** A draft that is missing, expired or unreadable is simply no draft. */
export const readDraft = (id: string) =>
  inTurn(async (): Promise<Draft | null> => {
    const db = await database();
    const sealed = await done<Sealed | undefined>(store(db, "drafts").get(id));
    if (!sealed || Date.now() - sealed.savedAt > TTL) return null;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: sealed.iv }, await secret(db), sealed.bytes);
    return JSON.parse(new TextDecoder().decode(plain)) as Draft;
  }).catch(() => null);

export const writeDraft = (id: string, draft: Draft) =>
  inTurn(async () => {
    const db = await database();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const bytes = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await secret(db), new TextEncoder().encode(JSON.stringify(draft)));
    await done(store(db, "drafts", "readwrite").put({ savedAt: draft.savedAt, iv, bytes } satisfies Sealed, id));
  }).catch(() => {});

export const removeDraft = (id: string) =>
  inTurn(async () => done(store(await database(), "drafts", "readwrite").delete(id))).catch(() => {});

/**
 * Lays saved values over the form's current shape: unknown keys are dropped and values of the
 * wrong type ignored, so a draft from an older version of a form cannot break it.
 */
export function merge<T>(shape: T, saved: unknown): T {
  if (Array.isArray(shape)) {
    if (!Array.isArray(saved)) return shape;
    return (shape.length ? saved.map((item) => merge(shape[0], item)) : saved) as T;
  }
  if (shape && typeof shape === "object") {
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return shape;
    const entries = Object.entries(shape);
    // An empty object is a free-form map, such as attendance keyed by employee.
    if (!entries.length) return saved as T;
    return Object.fromEntries(entries.map(([k, v]) => [k, merge(v, (saved as Record<string, unknown>)[k])])) as T;
  }
  if (shape === null || shape === undefined) return (typeof saved === "string" || saved === null ? saved : shape) as T;
  return (typeof saved === typeof shape ? saved : shape) as T;
}
