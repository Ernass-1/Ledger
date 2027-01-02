const DB_NAME = "ledger-storage";
const DB_VERSION = 2;
const STORE_NAME = "records";
const BACKUP_STORE = "backups";
const PRIMARY_KEY = "primary";
const META_KEY = "ledger.storage.updatedAt.v1";
const LEGACY_DATA_KEY = "ledger.data.v1";
const LEGACY_BACKUP_KEY = "ledger.autobackups.v1";

let databasePromise;
let writeQueue = Promise.resolve();
let storageChannel;
const getStorageChannel = () => { if (typeof BroadcastChannel === "undefined") return null; if (!storageChannel) storageChannel = new BroadcastChannel("ledger-storage-sync-v1"); return storageChannel; };
export const subscribeLedgerStorage = callback => { const channel=getStorageChannel(); if(!channel)return ()=>{}; const listener=event=>callback(event.data); channel.addEventListener("message",listener); return ()=>channel.removeEventListener("message",listener); };
export const getLedgerStorageEstimate = async () => { try { if(!navigator.storage?.estimate)return {supported:false,usage:null,quota:null}; const estimate=await navigator.storage.estimate(); return {supported:true,usage:Number(estimate.usage||0),quota:Number(estimate.quota||0)}; } catch { return {supported:false,usage:null,quota:null}; } };
export const writeLedgerCompatibilityCopy = data => { try { localStorage.setItem(LEGACY_DATA_KEY,JSON.stringify(data)); return true; } catch { return false; } };

const openDatabase = () => {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("IndexedDB is unavailable"));
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (!db.objectStoreNames.contains(BACKUP_STORE)) db.createObjectStore(BACKUP_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); databasePromise = null; };
      resolve(db);
    };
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

const readLegacy = key => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
};

const writePrimary = async (data, updatedAt, expectedRevision) => {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    let written = false;
    const currentRequest = store.get(PRIMARY_KEY);
    currentRequest.onsuccess = () => {
      const current = currentRequest.result;
      if (expectedRevision != null && Number(current?.updatedAt || 0) !== Number(expectedRevision)) return;
      if (current && Number(current.updatedAt) >= Number(updatedAt)) return;
      store.put({ id: PRIMARY_KEY, data, updatedAt });
      written = true;
    };
    transaction.oncomplete = () => resolve(written);
    transaction.onerror = () => reject(transaction.error || new Error("Could not write IndexedDB"));
    transaction.onabort = () => reject(transaction.error || new Error("IndexedDB write was aborted"));
  });
};

export const listLedgerBackups = async () => {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = db.transaction(BACKUP_STORE, "readonly").objectStore(BACKUP_STORE).getAll();
    request.onsuccess = () => resolve((request.result || []).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5));
    request.onerror = () => reject(request.error || new Error("Could not read restore points"));
  });
};

export const createLedgerBackup = async snapshot => {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(BACKUP_STORE, "readwrite");
    const store = transaction.objectStore(BACKUP_STORE);
    store.put(snapshot);
    const allRequest = store.getAll();
    allRequest.onsuccess = () => {
      const ordered = (allRequest.result || []).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      ordered.slice(5).forEach(item => store.delete(item.id));
    };
    transaction.oncomplete = async () => resolve(await listLedgerBackups());
    transaction.onerror = () => reject(transaction.error || new Error("Could not create restore point"));
    transaction.onabort = () => reject(transaction.error || new Error("Restore point write was aborted"));
  });
};

const migrateLegacyBackups = async db => {
  const legacy = readLegacy(LEGACY_BACKUP_KEY);
  if (!Array.isArray(legacy) || !legacy.length) return;
  await new Promise((resolve, reject) => {
    const transaction = db.transaction(BACKUP_STORE, "readwrite");
    const store = transaction.objectStore(BACKUP_STORE);
    legacy.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 5).forEach(item => { if (item?.id && item?.data) store.put(item); });
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error("Could not migrate restore points"));
    transaction.onabort = () => reject(transaction.error || new Error("Restore-point migration was aborted"));
  });
  try { localStorage.removeItem(LEGACY_BACKUP_KEY); } catch {}
};

export const loadLedgerStorage = async fallbackData => {
  const db = await openDatabase();
  await migrateLegacyBackups(db);
  const stored = await readPrimary(db);
  const localUpdatedAt = (() => { try { return Number(localStorage.getItem(META_KEY)) || 0; } catch { return 0; } })();
  if (stored?.data) {
    // IndexedDB is authoritative. The localStorage timestamp is metadata only.
    try {
      localStorage.setItem(LEGACY_DATA_KEY, JSON.stringify(stored.data));
      localStorage.setItem(META_KEY, String(stored.updatedAt));
    } catch {}
    return { data: stored.data, backend: "indexeddb", migrated: false, revision:Number(stored.updatedAt||0), backups: await listLedgerBackups() };
  }
  const legacyData = readLegacy(LEGACY_DATA_KEY) || fallbackData;
  return { data: legacyData, backend: "indexeddb", migrated: true, revision:0, needsWrite: true, backups: await listLedgerBackups() };
};

export const persistLedgerStorage = (data, updatedAt = Date.now(), expectedRevision = null) => {
  const task = writeQueue.then(async () => {
    const written = await writePrimary(data, updatedAt, expectedRevision);
    if (written) {
      // IndexedDB is the normal write path. Notify other tabs after commit.
      getStorageChannel()?.postMessage({ type:"ledger-updated", updatedAt:Number(updatedAt) });
    }
    return written;
  });
  writeQueue = task.catch(() => {});
  return task;
};

export const ledgerStorageInfo = () => ({ database: DB_NAME, store: STORE_NAME, backupStore: BACKUP_STORE, mode: typeof indexedDB === "undefined" ? "unavailable" : "indexeddb" });
