const DB_NAME = "ledger-storage";
const DB_VERSION = 1;
const STORE_NAME = "records";
const PRIMARY_KEY = "primary";
const META_KEY = "ledger.storage.updatedAt.v1";

let databasePromise;
let writeQueue = Promise.resolve();

const openDatabase = () => {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable"));
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open IndexedDB"));
    request.onblocked = () => reject(new Error("IndexedDB upgrade is blocked by another open tab"));
  }).catch(error => { databasePromise = null; throw error; });
  return databasePromise;
};

const readPrimary = async db => new Promise((resolve, reject) => {
  const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(PRIMARY_KEY);
  request.onsuccess = () => resolve(request.result || null);
  request.onerror = () => reject(request.error || new Error("Could not read IndexedDB"));
});

const writePrimary = async (data, updatedAt) => {
  const db = await openDatabase();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put({ id: PRIMARY_KEY, data, updatedAt });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not write IndexedDB"));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB write was aborted"));
  });
};

export const loadLedgerStorage = async fallbackData => {
  const db = await openDatabase();
  const stored = await readPrimary(db);
  let localUpdatedAt = 0;
  try { localUpdatedAt = Number(localStorage.getItem(META_KEY)) || 0; } catch {}
  if (stored?.data && (localUpdatedAt === 0 || stored.updatedAt > localUpdatedAt)) {
    try {
      localStorage.setItem("ledger.data.v1", JSON.stringify(stored.data));
      localStorage.setItem(META_KEY, String(stored.updatedAt));
    } catch {}
    return { data: stored.data, backend: "indexeddb", migrated: false };
  }
  const updatedAt = Math.max(Date.now(), localUpdatedAt + 1);
  await writePrimary(fallbackData, updatedAt);
  try { localStorage.setItem(META_KEY, String(updatedAt)); } catch {}
  return { data: fallbackData, backend: "indexeddb", migrated: !stored };
};

export const persistLedgerStorage = (data, updatedAt = Date.now()) => {
  const task = writeQueue.then(async () => {
    await writePrimary(data, updatedAt);
    try { localStorage.setItem(META_KEY, String(updatedAt)); } catch {}
    return true;
  });
  writeQueue = task.catch(() => {});
  return task;
};

export const ledgerStorageInfo = () => ({ database: DB_NAME, store: STORE_NAME, mode: typeof indexedDB === "undefined" ? "unavailable" : "indexeddb" });
