// Minimal IndexedDB helper for the offline mutation queue.
// Kept dependency-free so it can be used from the service worker and the app.

export const DB_NAME = 'amana-offline';
export const DB_VERSION = 2;
export const QUEUE_STORE = 'mutation-queue';

// Legacy database identifiers that may exist from earlier versions and must be
// cleaned up so stale, incompatible schemas cannot block initialization.
const LEGACY_DB_NAMES = ['handsoff-offline'];

// Legacy object store names that were created with an incompatible schema
// (e.g. string keyPath 'id' instead of autoIncrement numeric ids).
const LEGACY_STORE_NAMES = ['mutations'];

export interface QueuedMutation {
  id?: number;
  url: string;
  method: string;
  body?: unknown;
  headers?: Record<string, string>;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
}

export interface QueueEntrySummary {
  key: IDBValidKey;
  summary: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function deleteLegacyDatabases(): Promise<void> {
  if (!isIndexedDbAvailable()) {
    return Promise.resolve();
  }
  const deletions = LEGACY_DB_NAMES.map(
    (name) =>
      new Promise<void>((resolve) => {
        try {
          const request = indexedDB.deleteDatabase(name);
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
          request.onblocked = () => resolve();
        } catch {
          resolve();
        }
      }),
  );
  return Promise.all(deletions).then(() => undefined);
}

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB is not available in this environment'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      // Remove any legacy incompatible stores before creating the canonical one.
      for (const legacyName of LEGACY_STORE_NAMES) {
        if (db.objectStoreNames.contains(legacyName)) {
          db.deleteObjectStore(legacyName);
        }
      }
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        store = db.createObjectStore(QUEUE_STORE, {
          keyPath: 'id',
          autoIncrement: true,
        });
      } else {
        const tx = request.transaction;
        store = tx
          ? tx.objectStore(QUEUE_STORE)
          : (db.transaction(QUEUE_STORE, 'versionchange').objectStore(QUEUE_STORE));
      }
      if (!store.indexNames.contains('nextAttemptAt')) {
        store.createIndex('nextAttemptAt', 'nextAttemptAt', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Ensure the canonical store exists even if the DB was created by an
      // older/foreign schema that never ran our upgrade handler.
      if (!db.objectStoreNames.contains(QUEUE_STORE)) {
        db.close();
        reject(new Error(`Object store "${QUEUE_STORE}" is missing from "${DB_NAME}"`));
        return;
      }
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Opens the canonical database after cleaning up any legacy databases.
 * All queue helpers go through this so a stale schema can never cause a
 * NotFoundError.
 */
async function openDbReady(): Promise<IDBDatabase> {
  await deleteLegacyDatabases();
  return openDb();
}

export async function enqueueMutation(
  mutation: Omit<QueuedMutation, 'id' | 'createdAt' | 'attempts' | 'nextAttemptAt'>,
): Promise<number> {
  const db = await openDbReady();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    const now = Date.now();
    const record: Omit<QueuedMutation, 'id'> = {
      ...mutation,
      createdAt: now,
      attempts: 0,
      nextAttemptAt: now,
    };
    const request = store.add(record);
    request.onsuccess = () => resolve(request.result as number);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

export async function getAllMutations(): Promise<QueuedMutation[]> {
  const db = await openDbReady();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const store = tx.objectStore(QUEUE_STORE);
    const request = store.getAll();
    request.onsuccess = () => resolve(request.result as QueuedMutation[]);
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

export async function clearQueue(): Promise<void> {
  const db = await openDbReady();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readwrite');
    const store = tx.objectStore(QUEUE_STORE);
    const request = store.clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}

/**
 * Diagnostic helper: list every stored key in the queue store along with a
 * short, human-readable payload summary. Used by the dev-test fixtures view.
 */
export async function listQueueEntries(): Promise<QueueEntrySummary[]> {
  const db = await openDbReady();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(QUEUE_STORE, 'readonly');
    const store = tx.objectStore(QUEUE_STORE);
    const request = store.openCursor();
    const entries: QueueEntrySummary[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(entries);
        return;
      }
      const value = cursor.value as QueuedMutation;
      const bodyPreview =
        value.body === undefined
          ? ''
          : ` body=${JSON.stringify(value.body).slice(0, 80)}`;
      entries.push({
        key: cursor.key,
        summary: `${value.method} ${value.url} attempts=${value.attempts}${bodyPreview}`,
      });
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => db.close();
  });
}
