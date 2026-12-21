export const SW_UPDATE_AVAILABLE_EVENT = "amana:sw-update-available";
export const SYNC_TRADE_QUEUE_EVENT = "amana:sync-trade-queue";
const SYNC_TAG = "sync-trade-queue";

/**
 * Cache version tag. Bump this whenever the frontend build changes so that
 * legacy cache buckets from older deployments are purged on upgrade.
 */
export const SW_CACHE_VERSION = "v1";
export const SW_CACHE_PREFIX = "amana-cache-";
export const SW_API_CACHE_PREFIX = "amana-api-cache-";
export const SW_CACHE_TAG = `${SW_CACHE_PREFIX}${SW_CACHE_VERSION}`;
export const SW_API_CACHE_TAG = `${SW_API_CACHE_PREFIX}${SW_CACHE_VERSION}`;
export const SW_LEGACY_CACHE_PREFIX = "amana-";
export const SW_ACTIVE_CACHES: readonly string[] = [
  SW_CACHE_TAG,
  SW_API_CACHE_TAG,
];

/**
 * Purge legacy Cache Storage buckets from older deployments. Only buckets
 * matching the `amana-` prefix that are not in the active allowlist are
 * removed, so unrelated origin caches are preserved and active service
 * worker caches are never deleted.
 */
export async function purgeLegacyCaches(
  activeCaches: readonly string[] = SW_ACTIVE_CACHES,
): Promise<string[]> {
  if (typeof window === "undefined") return [];
  if (!("caches" in window)) return [];

  const purged: string[] = [];
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys.map(async (key) => {
        if (!key.startsWith(SW_LEGACY_CACHE_PREFIX)) return;
        if (activeCaches.includes(key)) return;
        const deleted = await caches.delete(key);
        if (deleted) purged.push(key);
      }),
    );
    if (purged.length > 0) {
      console.log("[SW] Purged legacy caches:", purged);
    }
  } catch (err) {
    console.warn("[SW] Failed to purge legacy caches:", err);
  }
  return purged;
}

/**
 * Ask the waiting service worker to activate immediately and take control of
 * open clients. The SW is expected to call `clients.claim()` on activate.
 */
export function activateWaitingWorker(worker: ServiceWorker) {
  worker.postMessage({ type: "SKIP_WAITING" });
}

let swListenersAttached = false;

export function registerServiceWorker(onUpdateAvailable?: (waiting: ServiceWorker) => void) {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;

  const notifyWaiting = (worker: ServiceWorker) => {
    onUpdateAvailable?.(worker);
    window.dispatchEvent(
      new CustomEvent(SW_UPDATE_AVAILABLE_EVENT, { detail: { waiting: worker } }),
    );
  };

  const doRegister = () => {
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        console.log("[SW] Service worker registered");

        // Legacy cache buckets are purged by the service worker's `activate`
        // handler so page loads never delete active caches.

        if (registration.waiting) {
          notifyWaiting(registration.waiting);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              notifyWaiting(installing);
            }
          });
        });
      })
      .catch((err) => {
        console.warn("[SW] Service worker registration failed:", err);
      });
  };

  // Register immediately if the window `load` event has already fired (e.g.
  // when a hydrated client component mounts after load), otherwise wait for it.
  if (document.readyState === "complete") {
    doRegister();
  } else {
    window.addEventListener("load", doRegister, { once: true });
  }

  // Guard against duplicate listeners from repeated calls (e.g. React
  // StrictMode double-effects in development).
  if (swListenersAttached) return;
  swListenersAttached = true;

  // Reload once the new SW takes control so the page is served by it.
  // Only reload when a previous controller existed, so the first-ever SW
  // install (which claims the page) does not trigger an unexpected reload.
  let refreshing = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    if (!hadController) return;
    refreshing = true;
    window.location.reload();
  });

  // The service worker asks open pages to flush the trade queue (#424).
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type === "SYNC_TRADE_QUEUE") {
      window.dispatchEvent(new Event(SYNC_TRADE_QUEUE_EVENT));
    }
  });

  // Ask for a background sync when the network returns. Browsers without
  // Background Sync flush the queue from the page instead (#424).
  window.addEventListener("online", () => {
    navigator.serviceWorker.ready.then((registration) => {
      const sync = (registration as ServiceWorkerRegistration & {
        sync?: { register(tag: string): Promise<void> };
      }).sync;
      if (!sync) {
        window.dispatchEvent(new Event(SYNC_TRADE_QUEUE_EVENT));
        return;
      }
      sync.register(SYNC_TAG).catch(() => window.dispatchEvent(new Event(SYNC_TRADE_QUEUE_EVENT)));
    });
  });
}

/**
 * Navigation fallback for offline users.
 *
 * Offline navigation is handled entirely by the service worker: when a
 * navigation request fails because the network is unavailable, `sw.js`
 * serves the branded `/offline.html` page instead of the browser's default
 * network error. The SW does not emit a `NAVIGATION_OFFLINE` message, so no
 * page-side listener is required. This function is retained as a no-op for
 * backwards compatibility with existing callers.
 */
export function registerOfflineNavigationFallback() {
  // Intentionally empty: offline navigation is served by the service worker.
}
