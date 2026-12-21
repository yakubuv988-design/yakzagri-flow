/**
 * Offline mutation queue helpers.
 *
 * This module is a thin re-export layer over `./db`, which owns the single
 * canonical IndexedDB schema for offline mutation storage. Keeping the schema
 * in one place prevents the object store mismatch that previously occurred
 * when two modules opened the same database at the same version with
 * incompatible stores.
 */

import {
  DB_NAME,
  DB_VERSION,
  QUEUE_STORE,
  openDb,
  enqueueMutation,
  getAllMutations,
  clearQueue,
  listQueueEntries,
} from './db';

export type { QueuedMutation, QueueEntrySummary } from './db';

// Canonical schema constants.
export { DB_NAME, DB_VERSION, QUEUE_STORE };

// Backwards-compatible aliases for the legacy constant names.
export const OFFLINE_DB_NAME = DB_NAME;
export const OFFLINE_DB_VERSION = DB_VERSION;
export const OFFLINE_QUEUE_STORE = QUEUE_STORE;

// Backwards-compatible alias for the legacy opener name.
export const openOfflineDb = openDb;

export { enqueueMutation, getAllMutations, clearQueue, listQueueEntries };
