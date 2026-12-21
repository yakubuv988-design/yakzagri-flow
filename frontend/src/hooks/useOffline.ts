import { useCallback, useEffect, useRef, useState } from 'react';

const HEALTH_CHECK_URL = '/api/health';
const FALLBACK_CHECK_URL = '/api/flags';
const MIN_INTERVAL_MS = 5000;
const MAX_INTERVAL_MS = 60000;
const PROBE_TIMEOUT_MS = 10000;

export type ConnectionStatus = 'online' | 'offline' | 'backend-unreachable';

export interface UseOfflineResult {
  isOnline: boolean;
  isOffline: boolean;
  status: ConnectionStatus;
  checkConnection: () => Promise<boolean>;
}

async function probe(url: string, signal: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener('abort', onAbort);
  try {
    return await fetch(url, { signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', onAbort);
  }
}

export function useOffline(): UseOfflineResult {
  const [status, setStatus] = useState<ConnectionStatus>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online',
  );

  const isMountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalRef = useRef(MIN_INTERVAL_MS);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const checkConnection = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (isMountedRef.current) setStatus('offline');
      return false;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await probe(HEALTH_CHECK_URL, controller.signal);
      if (!isMountedRef.current || controller.signal.aborted) return false;

      if (response.ok) {
        intervalRef.current = MIN_INTERVAL_MS;
        setStatus('online');
        return true;
      }

      // Backend responded with an error (e.g. 5xx) while device is online.
      if (response.status >= 500) {
        setStatus('backend-unreachable');
        return false;
      }

      setStatus('online');
      return true;
    } catch (error) {
      if (!isMountedRef.current || controller.signal.aborted) return false;

      // Distinguish genuine device offline from backend/CORS failures.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('offline');
        return false;
      }

      // Device reports online; verify via same-origin fallback before forcing offline.
      try {
        const fallback = await probe(FALLBACK_CHECK_URL, controller.signal);
        if (!isMountedRef.current || controller.signal.aborted) return false;
        if (fallback.ok || fallback.status < 500) {
          setStatus('online');
          return true;
        }
      } catch {
        // fall through to backend-unreachable
      }

      if (isMountedRef.current && !controller.signal.aborted) {
        setStatus('backend-unreachable');
      }
      return false;
    }
  }, []);

  const scheduleNext = useCallback(() => {
    clearTimer();
    if (!isMountedRef.current) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

    const delay = intervalRef.current;
    intervalRef.current = Math.min(intervalRef.current * 2, MAX_INTERVAL_MS);

    timerRef.current = setTimeout(async () => {
      timerRef.current = null;
      if (!isMountedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      await checkConnection();
      if (!isMountedRef.current) return;
      scheduleNext();
    }, delay);
  }, [checkConnection, clearTimer]);

  useEffect(() => {
    isMountedRef.current = true;

    const handleOnline = () => {
      if (!isMountedRef.current) return;
      intervalRef.current = MIN_INTERVAL_MS;
      setStatus('online');
      void checkConnection();
    };

    const handleOffline = () => {
      if (!isMountedRef.current) return;
      setStatus('offline');
    };

    const handleVisibilityChange = () => {
      if (!isMountedRef.current) return;
      if (document.visibilityState === 'hidden') {
        clearTimer();
      } else {
        intervalRef.current = MIN_INTERVAL_MS;
        void checkConnection().then(() => {
          if (isMountedRef.current) scheduleNext();
        });
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (document.visibilityState !== 'hidden') {
      scheduleNext();
    }

    return () => {
      isMountedRef.current = false;
      clearTimer();
      abortRef.current?.abort();
      abortRef.current = null;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [checkConnection, clearTimer, scheduleNext]);

  return {
    isOnline: status === 'online',
    isOffline: status === 'offline',
    status,
    checkConnection,
  };
}
