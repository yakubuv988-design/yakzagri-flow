import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  computeReplayBackoffMs,
  isQueuedActionExpired,
  MAX_QUEUE_TTL_MS,
  useOfflineQueueStore,
} from '../offlineQueueStore';
import type { QueuedAction } from '../offlineQueueStore';

const makeAction = (overrides: Partial<QueuedAction> = {}): QueuedAction => ({
  id: 'action-1',
  type: 'trade.create',
  payload: { symbol: 'AAPL', quantity: 1 },
  createdAt: Date.now(),
  attempts: 0,
  ...overrides,
});

describe('computeReplayBackoffMs', () => {
  it('follows the exponential schedule (1s, 2s, 4s, 8s)', () => {
    const mid = () => 0.5; // no jitter offset
    expect(computeReplayBackoffMs(0, mid)).toBe(1000);
    expect(computeReplayBackoffMs(1, mid)).toBe(2000);
    expect(computeReplayBackoffMs(2, mid)).toBe(4000);
    expect(computeReplayBackoffMs(3, mid)).toBe(8000);
  });

  it('applies +/- 20% jitter around the base interval', () => {
    expect(computeReplayBackoffMs(2, () => 0)).toBe(3200);
    expect(computeReplayBackoffMs(2, () => 1)).toBe(4800);
  });

  it('produces a spread of jittered values', () => {
    const samples = Array.from({ length: 200 }, () => computeReplayBackoffMs(3));
    const min = Math.min(...samples);
    const max = Math.max(...samples);
    expect(min).toBeGreaterThanOrEqual(6400);
    expect(max).toBeLessThanOrEqual(9600);
    expect(new Set(samples).size).toBeGreaterThan(1);
  });

  it('caps the maximum backoff interval at 30 seconds', () => {
    expect(computeReplayBackoffMs(10, () => 0.5)).toBe(30000);
    expect(computeReplayBackoffMs(10, () => 1)).toBe(30000);
    expect(computeReplayBackoffMs(20, () => 0)).toBeLessThanOrEqual(30000);
  });
});

describe('MAX_QUEUE_TTL_MS', () => {
  it('is 24 hours in milliseconds', () => {
    expect(MAX_QUEUE_TTL_MS).toBe(24 * 60 * 60 * 1000);
  });
});

describe('isQueuedActionExpired', () => {
  it('returns false for a fresh action within the TTL', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: now - 60 * 1000 });
    expect(isQueuedActionExpired(action, now)).toBe(false);
  });

  it('returns false for an action exactly at the TTL boundary', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: now - MAX_QUEUE_TTL_MS });
    expect(isQueuedActionExpired(action, now)).toBe(false);
  });

  it('returns true for an action older than the TTL', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: now - MAX_QUEUE_TTL_MS - 1 });
    expect(isQueuedActionExpired(action, now)).toBe(true);
  });

  it('treats missing createdAt as expired', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: undefined as unknown as number });
    expect(isQueuedActionExpired(action, now)).toBe(true);
  });

  it('treats NaN createdAt as expired', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: Number.NaN });
    expect(isQueuedActionExpired(action, now)).toBe(true);
  });

  it('treats non-numeric createdAt as expired', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: 'not-a-timestamp' as unknown as number });
    expect(isQueuedActionExpired(action, now)).toBe(true);
  });

  it('treats non-finite createdAt as expired', () => {
    const now = Date.now();
    const action = makeAction({ createdAt: Number.POSITIVE_INFINITY });
    expect(isQueuedActionExpired(action, now)).toBe(true);
  });
});

describe('useOfflineQueueStore.replay', () => {
  beforeEach(() => {
    useOfflineQueueStore.setState({ queue: [], isReplaying: false });
  });

  it('drops expired entries, reports them in expired, and never calls the executor', async () => {
    const now = Date.now();
    const fresh = makeAction({ id: 'fresh', createdAt: now - 1000 });
    const expired = makeAction({ id: 'expired', createdAt: now - MAX_QUEUE_TTL_MS - 1000 });
    const malformed = makeAction({
      id: 'malformed',
      createdAt: 'garbage' as unknown as number,
    });

    useOfflineQueueStore.setState({ queue: [fresh, expired, malformed] });

    const executor = vi.fn().mockResolvedValue(undefined);
    const result = await useOfflineQueueStore.getState().replay(executor);

    expect(result.expired).toEqual(expect.arrayContaining(['expired', 'malformed']));
    expect(result.expired).toHaveLength(2);
    expect(result.succeeded).toContain('fresh');
    expect(result.failed).toEqual([]);
    expect(result.dropped).toEqual([]);

    expect(executor).toHaveBeenCalledTimes(1);
    expect(executor).toHaveBeenCalledWith(expect.objectContaining({ id: 'fresh' }));

    const remainingIds = useOfflineQueueStore.getState().queue.map((a) => a.id);
    expect(remainingIds).not.toContain('expired');
    expect(remainingIds).not.toContain('malformed');
  });
});