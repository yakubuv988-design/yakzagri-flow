const CACHE_VERSION = "v1";
const CACHE_PREFIX = "amana-cache-";
const API_CACHE_PREFIX = "amana-api-cache-";
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
const API_CACHE_NAME = `${API_CACHE_PREFIX}${CACHE_VERSION}`;
const API_CACHE_TTL_MS = 5 * 60 * 1000;
const API_CACHE_MAX_ENTRIES = 100;
const OFFLINE_URL = "/offline.html";
const STATIC_ASSET_PATTERN = /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2?|ttf|otf|webp|avif)$/;

const STATIC_ASSETS = [
  "/",
  "/manifest.json",
  OFFLINE_URL,
];

const swScope = typeof self !== "undefined" ? self : globalThis;

if (typeof swScope.addEventListener === "function") {
  swScope.addEventListener("install", (event) => {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => {
        return cache.addAll(STATIC_ASSETS);
      })
    );
  });

  swScope.addEventListener("activate", (event) => {
    event.waitUntil(
      purgeLegacyCaches().then(() => {
        if (swScope.clients && typeof swScope.clients.claim === "function") {
          return swScope.clients.claim();
        }
        return undefined;
      })
    );
  });

  swScope.addEventListener("message", (event) => {
    if (event && event.data && event.data.type === "SKIP_WAITING") {
      if (typeof swScope.skipWaiting === "function") {
        swScope.skipWaiting();
      }
    }
  });

  // Background Sync: ask open pages to flush the trade queue (#424).
  swScope.addEventListener("sync", (event) => {
    if (event.tag !== "sync-trade-queue") return;
    event.waitUntil(
      swScope.clients.matchAll({ type: "window" }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: "SYNC_TRADE_QUEUE" }));
      })
    );
  });

  swScope.addEventListener("fetch", handleFetch);
}

// Delete legacy Amana cache buckets (matching the `amana-` prefix) that do not
// belong to the current version tag so stale HTML/JS chunks from previous
// deploys can never be served alongside the new build. Unrelated origin caches
// are left untouched.
async function purgeLegacyCaches() {
  const activeCaches = [CACHE_NAME, API_CACHE_NAME];
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("amana-") && !activeCaches.includes(key))
      .map((key) => caches.delete(key))
  );
}

function isNavigationRequest(request) {
  if (!request) return false;
  if (request.mode === "navigate") return true;
  if (request.destination === "document") return true;
  const accept = request.headers && typeof request.headers.get === "function"
    ? request.headers.get("accept")
    : null;
  return typeof accept === "string" && accept.includes("text/html");
}

function isJsonApiRequest(request, url) {
  if (url.pathname.startsWith("/api/")) return true;
  const accept = request.headers && typeof request.headers.get === "function"
    ? request.headers.get("accept")
    : null;
  return typeof accept === "string" && accept.includes("application/json");
}

function handleFetch(event) {
  const { request } = event;

  // Never cache streaming/video/audio or range requests.
  if (request.headers && typeof request.headers.has === "function" && request.headers.has("range")) {
    return;
  }
  const destination = request.destination;
  if (destination === "video" || destination === "audio") {
    return;
  }

  const url = new URL(request.url);

  // Cross-origin requests (Stellar RPC, Horizon, Pinata/IPFS, etc.) must bypass
  // the service worker entirely so we never interfere with their CORS/status/binary semantics.
  if (typeof swScope.location !== "undefined" && url.origin !== swScope.location.origin) {
  // Document navigation requests: network-first, falling back to the cached
  // offline shell when the network is unavailable and the route is uncached.
  // Must run before the API/trades data matcher so HTML navigations to
  // /trades/* are never served raw JSON 503 responses.
  if (request.method === "GET" && isNavigationRequest(request)) {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Commodity metadata rarely changes: serve the cached copy at once and refresh it in the background (#427).
  if (url.pathname.startsWith("/api/v1/commodities")) {
    event.respondWith(staleWhileRevalidate(request));
    return;
  }

  // App data routes (API & explicit JSON requests): network-first with cache
  // fallback for GET, while non-GET mutations (POST, OPTIONS, etc.) bypass
  // caching and succeed online.
  if (isJsonApiRequest(request, url)) {
    event.respondWith(networkFirstWithCache(request));
    return;
  }

  // Same-origin static assets: stale-while-revalidate for GET.
  if (
    typeof swScope.location !== "undefined" &&
    url.origin === swScope.location.origin &&
    (url.pathname.startsWith("/_next/") || STATIC_ASSET_PATTERN.test(url.pathname))
  ) {
    if (request.method === "GET") {
      event.respondWith(staleWhileRevalidate(request));
      return;
    }
  }

  event.respondWith(networkFirstWithCache(request));
}

async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    if (offline) return offline;
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/html" },
    });
  }
}

async function cacheFirst(request) {
  if (request.method !== "GET") {
    return fetch(request);
  }
  const cached = await caches.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && request.method === "GET") {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return new Response("Offline", { status: 503 });
  }
}

async function staleWhileRevalidate(request) {
  if (request.method !== "GET") {
    return fetch(request);
  }
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response.ok && request.method === "GET") {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => cached || new Response("Offline", { status: 503 }));
  return cached || network;
}

async function trimApiCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= API_CACHE_MAX_ENTRIES) return;
  const excess = keys.length - API_CACHE_MAX_ENTRIES;
  await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
}

async function networkFirstWithCache(request) {
  // Non-GET requests (e.g. POST mutations, CORS preflight OPTIONS, PUT, DELETE):
  // The Cache API only supports GET requests. Calling cache.put with non-GET throws TypeError.
  // Branch on request.method === "GET" before any cache.put so mutations always reach the network
  // and successful responses are returned without throwing TypeError or falling back to 503 offline JSON.
  if (request.method !== "GET") {
    try {
      return await fetch(request);
    } catch {
      return new Response(JSON.stringify({ offline: true, error: "You are offline" }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  try {
    const response = await fetch(request);
    if (response.ok && request.method === "GET") {
      const cache = await caches.open(API_CACHE_NAME);
      const cloned = response.clone();
      const body = await cloned.arrayBuffer();
      const headers = new Headers(cloned.headers);
      headers.set("x-amana-cache-time", String(Date.now()));
      await cache.put(
        request,
        new Response(body, {
          status: cloned.status,
          statusText: cloned.statusText,
          headers,
        })
      );
      await trimApiCache(cache);
    }
    return response;
  } catch {
    if (request.method === "GET") {
      const cached = await caches.match(request);
      if (cached) {
        const cacheTime = cached.headers.get("x-amana-cache-time");
        if (cacheTime && Date.now() - parseInt(cacheTime) < API_CACHE_TTL_MS) {
          return cached;
        }
      }
    }
    return new Response(JSON.stringify({ offline: true, error: "You are offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

async function networkOnly(request) {
  try {
    return await fetch(request);
  } catch {
    return new Response(JSON.stringify({ offline: true, error: "You are offline" }), {
      status: 503,
      headers: { "Content-Type": "application/json" },
    });
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    handleFetch,
    networkFirstWithCache,
    networkFirstNavigation,
    isNavigationRequest,
    isJsonApiRequest,
    cacheFirst,
    staleWhileRevalidate,
    networkOnly,
    purgeLegacyCaches,
    CACHE_VERSION,
    CACHE_NAME,
    API_CACHE_NAME,
    API_CACHE_TTL_MS,
    OFFLINE_URL,
  };
}
