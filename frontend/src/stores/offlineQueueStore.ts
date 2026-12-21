"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { getOrCreateIdempotencyKey, clearIdempotencyKey } from "@/lib/idempotency";
import { generateCorrelationId } from "@/lib/correlationId";
import { ApiError } from "@/lib/api";

export type QueuedActionType = "create-trade" | "deposit" | "release" | "dispute" | "manifest";

export const MAX_REPLAY_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 30_000;
export const BACKOFF_JITTER_RATIO = 0.2;
export const MAX_QUEUE_TTL_MS = 24 * 60 * 60 * 1000;

export function isQueuedActionExpired(
  action: QueuedAction,
  now: number = Date.now(),
): boolean {
  const createdAt = action?.createdAt;
  if (typeof createdAt !== "string" || createdAt.trim() === "") {
    return true;
  }
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) {
    return true;
  }
  return now - createdMs > MAX_QUEUE_TTL_MS;
}

export function computeReplayBackoffMs(
  attempt: number,
  baseMs: number = BASE_BACKOFF_MS,
  jitterRatio: number = BACKOFF_JITTER_RATIO,
  random: () => number = Math.random,
): number {
  const exp = Math.max(0, Math.min(attempt - 1, 6));
  const raw = baseMs * Math.pow(2, exp);
  const capped = Math.min(raw, MAX_BACKOFF_MS);
  // Apply ±jitterRatio randomized jitter, then re-cap so the interval never exceeds MAX_BACKOFF_MS.
  const jitter = (random() * 2 - 1) * jitterRatio;
  const jittered = capped * (1 + jitter);
  return Math.max(0, Math.min(Math.round(jittered), MAX_BACKOFF_MS));
}

/**
 * SSR/privacy-mode-safe storage resolver. Falls back to an in-memory map when
 * `localStorage` is unavailable or throws (e.g. SecurityError in restricted
 * browsers, QuotaExceededError, or during SSR).
 */
function createSafeStorage(): Storage {
  const memory = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return memory.size;
    },
    clear: () => memory.clear(),
    getItem: (key) => (memory.has(key) ? memory.get(key)! : null),
    key: (index) => Array.from(memory.keys())[index] ?? null,
    removeItem: (key) => {
      memory.delete(key);
    },
    setItem: (key, value) => {
      memory.set(key, value);
    },
  };

  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return memoryStorage;
    }
    const probeKey = "__amana_offline_queue_probe__";
    window.localStorage.setItem(probeKey, "1");
    window.localStorage.removeItem(probeKey);
    return window.localStorage;
  } catch {
    return memoryStorage;
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = canonicalize(obj[key]);
    }
    return sorted;
  }
  return value;
}

function extractTradeScopeKey(action: {
  type: QueuedActionType;
  endpoint: string;
  body?: unknown;
}): string {
  const bodyObj =
    typeof action.body === "object" && action.body !== null
      ? (action.body as Record<string, unknown>)
      : null;
  const tradeId =
    typeof bodyObj?.tradeId === "string"
      ? bodyObj.tradeId
      : action.endpoint;
  return `${action.type}:${action.endpoint}:${tradeId}:${JSON.stringify(canonicalize(action.body ?? null))}`;
}

export interface QueuedAction {
  id: string;
  type: QueuedActionType;
  endpoint: string;
  method: string;
  body?: unknown;
  idempotencyKey: string;
  correlationId: string;
  createdAt: string;
  attempts: number;
}

const ACTION_LABELS: Record<QueuedActionType, string> = {
  "create-trade": "Create trade",
  deposit: "Deposit",
  release: "Release funds",
  dispute: "Open dispute",
  manifest: "Update manifest",
};

/**
 * Human-readable summary for a queued action, used by the Offline Queue
 * Inspector instead of reading a non-existent `label` field.
 */
export function getQueuedActionLabel(action: Pick<QueuedAction, "type" | "endpoint">): string {
  return ACTION_LABELS[action.type] ?? action.endpoint;
}

interface OfflineQueueState {
  queue: QueuedAction[];
  isOnline: boolean;
  enqueue: (
    action: Omit<QueuedAction, "id" | "createdAt" | "attempts" | "idempotencyKey" | "correlationId"> &
      Partial<Pick<QueuedAction, "idempotencyKey" | "correlationId">>,
  ) => QueuedAction;
  dequeue: (id: string) => void;
  clear: () => void;
  setOnline: (online: boolean) => void;
  replay: (
    executor: (action: QueuedAction) => Promise<void>,
    options?: { maxAttempts?: number; baseBackoffMs?: number },
  ) => Promise<{ succeeded: string[]; failed: string[]; dropped: string[]; expired: string[] }>;
}

let replayInFlight: Promise<{ succeeded: string[]; failed: string[]; dropped: string[]; expired: string[] }> | null = null;

export const useOfflineQueueStore = create<OfflineQueueState>()(
  persist(
    (set, get) => ({
      queue: [],
      isOnline: true,

      enqueue: (action) => {
        const incomingKey = extractTradeScopeKey(action);
        const existing = get().queue.find(
          (item) => extractTradeScopeKey(item) === incomingKey,
        );
        if (existing) {
          return existing;
        }

        const idempotencyKey =
          action.idempotencyKey ??
          getOrCreateIdempotencyKey(`queue:${action.type}:${action.endpoint}`);
        const correlationId = action.correlationId ?? generateCorrelationId();
        const entry: QueuedAction = {
          ...action,
          id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
          attempts: 0,
          idempotencyKey,
          correlationId,
        };
        set((s) => ({ queue: [...s.queue, entry] }));
        return entry;
      },

      dequeue: (id) => set((s) => ({ queue: s.queue.filter((a) => a.id !== id) })),

      clear: () => set({ queue: [] }),

      setOnline: (online) => set({ isOnline: online }),

      replay: async (executor, options) => {
        if (replayInFlight) {
          return replayInFlight;
        }

        const run = (async () => {
          const maxAttempts = options?.maxAttempts ?? MAX_REPLAY_ATTEMPTS;
          const baseBackoffMs = options?.baseBackoffMs ?? BASE_BACKOFF_MS;
          const { queue } = get();
          const succeeded: string[] = [];
          const failed: string[] = [];
          const dropped: string[] = [];
          const expired: string[] = [];

          for (const action of [...queue]) {
            if (isQueuedActionExpired(action)) {
              set((s) => ({ queue: s.queue.filter((a) => a.id !== action.id) }));
              expired.push(action.id);
              continue;
            }

            if (action.attempts >= maxAttempts) {
              set((s) => ({ queue: s.queue.filter((a) => a.id !== action.id) }));
              dropped.push(action.id);
              failed.push(action.id);
              continue;
            }

            const nextAttempt = action.attempts + 1;
            if (nextAttempt > 1 && baseBackoffMs > 0) {
              const delayMs = computeReplayBackoffMs(nextAttempt, baseBackoffMs);
              await new Promise((r) => setTimeout(r, delayMs));
            }

            try {
              // Increment attempts
              set((s) => ({
                queue: s.queue.map((a) =>
                  a.id === action.id ? { ...a, attempts: nextAttempt } : a,
                ),
              }));
              await executor({ ...action, attempts: nextAttempt });
              set((s) => ({ queue: s.queue.filter((a) => a.id !== action.id) }));
              succeeded.push(action.id);
              clearIdempotencyKey(`queue:${action.type}:${action.endpoint}`);
            } catch (err: unknown) {
              const isConflict =
                (err instanceof ApiError && err.status === 409) ||
                (typeof err === "object" && err !== null && ("status" in err && (err as { status: unknown }).status === 409)) ||
                (typeof err === "object" && err !== null && ("statusCode" in err && (err as { statusCode: unknown }).statusCode === 409)) ||
                (err instanceof Error && /409|conflict|already[- ]processed/i.test(err.message));

              if (isConflict) {
                // 409 indicates the action was already processed on the server with this idempotency key.
                // Resolve the queue entry instead of replaying forever (acceptance criteria).
                set((s) => ({ queue: s.queue.filter((a) => a.id !== action.id) }));
                succeeded.push(action.id);
                clearIdempotencyKey(`queue:${action.type}:${action.endpoint}`);
              } else {
                if (nextAttempt >= maxAttempts) {
                  set((s) => ({ queue: s.queue.filter((a) => a.id !== action.id) }));
                  dropped.push(action.id);
                }
                failed.push(action.id);
              }
            }
          }
          return { succeeded, failed, dropped, expired };
        })();

        replayInFlight = run;
        try {
          return await run;
        } finally {
          replayInFlight = null;
        }
      },
    }),
    {
      name: "amana-offline-queue",
      storage: createJSONStorage(() => createSafeStorage()),
      partialize: (state) => ({ queue: state.queue }),
    },
  ),
);
