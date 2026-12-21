import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useOfflineQueueStore } from './offlineQueueStore';

// Helper to reset the store between tests
function resetStore() {
  useOfflineQueueStore.setState({
    queue: [],
    isReplaying: false,
    isOnline: true,
  });
}

describe('offlineQueueStore', () => {
  beforeEach(() => {
    resetStore();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetStore();
  });

  describe('SSR-safe storage adapter', () => {
    it('initializes cleanly when localStorage is unavailable', () => {
      const original = globalThis.localStorage;
      // Simulate SSR / restricted environment where localStorage throws
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() {
          throw new Error('SecurityError: localStorage is not available');
        },
      });

      try {
        expect(() => useOfflineQueueStore.getState()).not.toThrow();
        expect(useOfflineQueueStore.getState().queue).toEqual([]);
      } finally {
        Object.defineProperty(globalThis, 'localStorage', {
          configurable: true,
          value: original,
        });
      }
    });
  });

  describe('replay() re-entrancy guard', () => {
    it('executes each queued item at most once when called concurrently', async () => {
      const executed: string[] = [];
      const item = {
        id: 'item-1',
        type: 'TRADE' as const,
        payload: { amount: 100 },
        timestamp: Date.now(),
      };

      useOfflineQueueStore.setState({
        queue: [item],
        isReplaying: false,
        isOnline: true,
      });

      // Simulate a slow executor so both replay() calls overlap
      const executor = vi.fn(async (queued: typeof item) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        executed.push(queued.id);
      });

      // Call replay twice simultaneously
      await Promise.all([
        useOfflineQueueStore.getState().replay(executor),
        useOfflineQueueStore.getState().replay(executor),
      ]);

      expect(executed).toEqual(['item-1']);
      expect(executor).toHaveBeenCalledTimes(1);
    });
  });

  describe('extractTradeScopeKey() key-order-insensitive deduplication', () => {
    it('produces the same scope key for payloads with different property ordering', () => {
      const payloadA = { a: 1, b: 2, c: { x: 10, y: 20 } };
      const payloadB = { c: { y: 20, x: 10 }, b: 2, a: 1 };

      const keyA = useOfflineQueueStore.getState().extractTradeScopeKey(payloadA);
      const keyB = useOfflineQueueStore.getState().extractTradeScopeKey(payloadB);

      expect(keyA).toBe(keyB);
    });

    it('deduplicates queued items with reordered payload keys', () => {
      const payloadA = { symbol: 'BTC', side: 'buy', amount: 1 };
      const payloadB = { amount: 1, side: 'buy', symbol: 'BTC' };

      useOfflineQueueStore.setState({
        queue: [],
        isReplaying: false,
        isOnline: true,
      });

      useOfflineQueueStore.getState().enqueue({
        id: 'a',
        type: 'TRADE',
        payload: payloadA,
        timestamp: Date.now(),
      });
      useOfflineQueueStore.getState().enqueue({
        id: 'b',
        type: 'TRADE',
        payload: payloadB,
        timestamp: Date.now(),
      });

      expect(useOfflineQueueStore.getState().queue).toHaveLength(1);
    });
  });
});
