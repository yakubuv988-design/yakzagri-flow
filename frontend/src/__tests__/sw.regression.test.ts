/**
 * Regression tests for Service Worker fetch handling (#7, #572)
 *
 * Verifies that:
 * 1. POST and OPTIONS requests (mutations & CORS preflights) bypass Cache API
 * 2. Cache.put() is never called with non-GET requests (which throws TypeError in Cache API)
 * 3. Network responses for POST and OPTIONS succeed and never return 503 offline JSON
 * 4. GET requests still use networkFirstWithCache as intended
 * 5. Document navigations to /trades/* are served by networkFirstNavigation
 *    (falling back to /offline.html) rather than the API data matcher (#572)
 */

// Import sw functions
const {
  networkFirstWithCache,
  networkFirstNavigation,
  handleFetch,
  API_CACHE_NAME,
  CACHE_NAME,
} = require("../../public/sw.js");

if (typeof (global as any).ReadableStream === "undefined") {
  (global as any).ReadableStream = require("stream/web").ReadableStream;
}
const undici = require("undici");
const UndiciResponse = undici.Response;
const UndiciRequest = undici.Request;
(global as any).Response = UndiciResponse;
(global as any).Request = UndiciRequest;
(global as any).Headers = undici.Headers;

describe("Service Worker POST/OPTIONS regression tests (#7)", () => {
  let mockCachePut: jest.Mock;
  let mockCacheMatch: jest.Mock;
  let mockCachesOpen: jest.Mock;
  let mockFetch: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();

    mockCachePut = jest.fn().mockImplementation((req: Request) => {
      // Per W3C Cache API specification, calling put() with non-GET throws TypeError
      const method = (req && req.method) || "GET";
      if (method !== "GET") {
        throw new TypeError(`Request method '${method}' is unsupported`);
      }
      return Promise.resolve();
    });

    mockCacheMatch = jest.fn().mockResolvedValue(null);

    const mockCache = {
      put: mockCachePut,
      match: mockCacheMatch,
    };

    mockCachesOpen = jest.fn().mockResolvedValue(mockCache);

    (global as any).caches = {
      open: mockCachesOpen,
      match: mockCacheMatch,
    };

    mockFetch = jest.fn();
    global.fetch = mockFetch;
  });

  describe("networkFirstWithCache — non-GET mutations & preflights", () => {
    it("handles POST trade creation without attempting cache.put and returns 201", async () => {
      const payload = { tradeId: "trade-new-123", amountCngn: "5000" };
      const expectedResponse = new UndiciResponse(JSON.stringify(payload), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
      mockFetch.mockResolvedValue(expectedResponse);

      const request = new UndiciRequest("http://localhost:3000/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(201);
      expect(mockCachePut).not.toHaveBeenCalled();
      const body = await response.json();
      expect(body).toEqual(payload);
      expect(body.offline).toBeUndefined();
    });

    it("handles POST /trades/:id/deposit without returning 503 offline JSON", async () => {
      const depositResponse = new UndiciResponse(
        JSON.stringify({ unsignedXdr: "deposit-xdr-data" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
      mockFetch.mockResolvedValue(depositResponse);

      const request = new UndiciRequest(
        "http://localhost:3000/trades/trade-123/deposit",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).not.toHaveBeenCalled();
      const body = await response.json();
      expect(body.unsignedXdr).toBe("deposit-xdr-data");
      expect(body.offline).toBeUndefined();
    });

    it("handles POST /trades/:id/confirm without returning 503 offline JSON", async () => {
      const confirmResponse = new UndiciResponse(
        JSON.stringify({ unsignedXdr: "confirm-xdr-data" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
      mockFetch.mockResolvedValue(confirmResponse);

      const request = new UndiciRequest(
        "http://localhost:3000/trades/trade-123/confirm",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).not.toHaveBeenCalled();
      const body = await response.json();
      expect(body.unsignedXdr).toBe("confirm-xdr-data");
      expect(body.offline).toBeUndefined();
    });

    it("handles POST /trades/:id/release without returning 503 offline JSON", async () => {
      const releaseResponse = new UndiciResponse(
        JSON.stringify({ unsignedXdr: "release-xdr-data" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
      mockFetch.mockResolvedValue(releaseResponse);

      const request = new UndiciRequest(
        "http://localhost:3000/trades/trade-123/release",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        }
      );

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).not.toHaveBeenCalled();
      const body = await response.json();
      expect(body.unsignedXdr).toBe("release-xdr-data");
      expect(body.offline).toBeUndefined();
    });

    it("handles POST /trades/:id/dispute without returning 503 offline JSON", async () => {
      const disputeResponse = new UndiciResponse(
        JSON.stringify({ unsignedXdr: "dispute-xdr-data" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
      mockFetch.mockResolvedValue(disputeResponse);

      const request = new UndiciRequest(
        "http://localhost:3000/trades/trade-123/dispute",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Disputed goods", category: "quality" }),
        }
      );

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).not.toHaveBeenCalled();
      const body = await response.json();
      expect(body.unsignedXdr).toBe("dispute-xdr-data");
      expect(body.offline).toBeUndefined();
    });

    it("handles OPTIONS preflight request without calling cache.put and returns 204", async () => {
      const optionsResponse = new UndiciResponse(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
        },
      });
      mockFetch.mockResolvedValue(optionsResponse);

      const request = new UndiciRequest("http://localhost:3000/api/trades", {
        method: "OPTIONS",
      });

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(204);
      expect(mockCachePut).not.toHaveBeenCalled();
    });

    it("returns 503 offline JSON when network actually fails for non-GET", async () => {
      mockFetch.mockRejectedValue(new Error("Failed to fetch"));

      const request = new UndiciRequest("http://localhost:3000/api/trades", {
        method: "POST",
        body: JSON.stringify({ amount: "100" }),
      });

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body.offline).toBe(true);
      expect(body.error).toBe("You are offline");
      expect(mockCachePut).not.toHaveBeenCalled();
    });
  });

  describe("networkFirstWithCache — GET requests", () => {
    it("caches successful GET requests using cache.put", async () => {
      const tradeData = { tradeId: "trade-123", status: "FUNDED" };
      const getResponse = new UndiciResponse(JSON.stringify(tradeData), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
      mockFetch.mockResolvedValue(getResponse);

      const request = new UndiciRequest("http://localhost:3000/api/trades/trade-123", {
        method: "GET",
        headers: { Accept: "application/json" },
      });

      const response = await networkFirstWithCache(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).toHaveBeenCalledTimes(1);
      const body = await response.json();
      expect(body).toEqual(tradeData);
    });
  });

  describe("handleFetch — document navigation vs API routing (#572)", () => {
    const makeNavigationRequest = (url: string) => {
      const req = new UndiciRequest(url, {
        method: "GET",
        headers: { Accept: "text/html,application/xhtml+xml" },
      });
      // Simulate a browser document navigation request
      Object.defineProperty(req, "mode", { value: "navigate", configurable: true });
      return req;
    };

    it("serves /offline.html for offline navigation to /trades/123 instead of raw JSON 503", async () => {
      const offlineHtml = "<!DOCTYPE html><html><body>Offline</body></html>";
      const offlineResponse = new UndiciResponse(offlineHtml, {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });

      // Network fails (offline); cache misses for the page, but /offline.html is cached
      mockFetch.mockRejectedValue(new Error("Failed to fetch"));
      mockCacheMatch.mockImplementation((req: any) => {
        const url = typeof req === "string" ? req : req.url;
        if (url && url.endsWith("/offline.html")) {
          return Promise.resolve(offlineResponse.clone());
        }
        return Promise.resolve(null);
      });

      const request = makeNavigationRequest("http://localhost:3000/trades/123");
      const response = await handleFetch(request);

      expect(response.status).toBe(200);
      const contentType = response.headers.get("Content-Type") || "";
      expect(contentType).toContain("text/html");
      const body = await response.text();
      expect(body).toContain("Offline");
      expect(body).not.toContain("\"offline\":true");
    });

    it("serves /offline.html for offline navigation to /trades/create", async () => {
      const offlineHtml = "<!DOCTYPE html><html><body>Offline</body></html>";
      const offlineResponse = new UndiciResponse(offlineHtml, {
        status: 200,
        headers: { "Content-Type": "text/html" },
      });

      mockFetch.mockRejectedValue(new Error("Failed to fetch"));
      mockCacheMatch.mockImplementation((req: any) => {
        const url = typeof req === "string" ? req : req.url;
        if (url && url.endsWith("/offline.html")) {
          return Promise.resolve(offlineResponse.clone());
        }
        return Promise.resolve(null);
      });

      const request = makeNavigationRequest("http://localhost:3000/trades/create");
      const response = await handleFetch(request);

      expect(response.status).toBe(200);
      const contentType = response.headers.get("Content-Type") || "";
      expect(contentType).toContain("text/html");
      const body = await response.text();
      expect(body).toContain("Offline");
      expect(body).not.toContain("\"offline\":true");
    });

    it("still routes JSON API GET requests under /api/ through networkFirstWithCache", async () => {
      const apiData = { tradeId: "trade-123", status: "FUNDED" };
      const apiResponse = new UndiciResponse(JSON.stringify(apiData), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
      mockFetch.mockResolvedValue(apiResponse);

      const request = new UndiciRequest("http://localhost:3000/api/trades/trade-123", {
        method: "GET",
        headers: { Accept: "application/json" },
      });

      const response = await handleFetch(request);

      expect(response.status).toBe(200);
      expect(mockCachePut).toHaveBeenCalledTimes(1);
      const body = await response.json();
      expect(body).toEqual(apiData);
    });
  });

  describe("Cache bucket alignment & legacy cache purging (#537)", () => {
    it("uses aligned cache bucket names in sw.js", () => {
      expect(CACHE_NAME).toBe("amana-cache-v1");
      expect(API_CACHE_NAME).toBe("amana-api-cache-v1");
    });

    it("purgeLegacyCaches deletes only amana- prefixed legacy buckets", async () => {
      const existingKeys = [
        "amana-cache-v1",
        "amana-api-cache-v1",
        "amana-cache-v0",
        "amana-api-cache-v0",
        "other-app-cache",
      ];
      const mockKeys = jest.fn().mockResolvedValue(existingKeys);
      const mockDelete = jest.fn().mockResolvedValue(true);
      (global as any).caches = {
        open: mockCachesOpen,
        match: mockCacheMatch,
        keys: mockKeys,
        delete: mockDelete,
      };

      const { purgeLegacyCaches } = require("../../public/sw.js");
      await purgeLegacyCaches();

      expect(mockKeys).toHaveBeenCalled();
      const deleted = mockDelete.mock.calls.map((c: any[]) => c[0]);
      expect(deleted).toEqual(
        expect.arrayContaining(["amana-cache-v0", "amana-api-cache-v0"])
      );
      expect(deleted).not.toContain("amana-cache-v1");
      expect(deleted).not.toContain("amana-api-cache-v1");
      expect(deleted).not.toContain("other-app-cache");
    });

    it("register-sw purgeLegacyCaches preserves active caches and non-Amana caches", async () => {
      const existingKeys = [
        "amana-cache-v1",
        "amana-api-cache-v1",
        "amana-cache-v0",
        "amana-api-cache-v0",
        "other-app-cache",
      ];
      const mockKeys = jest.fn().mockResolvedValue(existingKeys);
      const mockDelete = jest.fn().mockResolvedValue(true);
      (global as any).caches = {
        open: mockCachesOpen,
        match: mockCacheMatch,
        keys: mockKeys,
        delete: mockDelete,
      };

      const registerSw = require("../lib/register-sw");
      const purge =
        registerSw.purgeLegacyCaches ||
        registerSw.default?.purgeLegacyCaches ||
        registerSw.__purgeLegacyCaches;
      expect(typeof purge).toBe("function");
      await purge();

      const deleted = mockDelete.mock.calls.map((c: any[]) => c[0]);
      expect(deleted).not.toContain("amana-cache-v1");
      expect(deleted).not.toContain("amana-api-cache-v1");
      expect(deleted).not.toContain("other-app-cache");
      expect(deleted).toEqual(
        expect.arrayContaining(["amana-cache-v0", "amana-api-cache-v0"])
      );
    });
  });
});
