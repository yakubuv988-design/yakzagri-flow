import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const rpcEndpointsMock = vi.fn<() => string[]>();
const trackFailureMock = vi.fn();

vi.mock("@/lib/config/api", () => ({
  apiConfig: {
    getStellarRpcUrl: () => "https://primary.example.com",
  },
}));

vi.mock("@/lib/stellar/rpc", () => ({
  rpcEndpoints: () => rpcEndpointsMock(),
}));

vi.mock("@/lib/telemetry", () => ({
  trackFailure: (...args: unknown[]) => trackFailureMock(...args),
}));

import { pollTransaction } from "@/lib/stellar/broadcast";

const HASH = "abc123hash";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("pollTransaction", () => {
  beforeEach(() => {
    rpcEndpointsMock.mockReset();
    trackFailureMock.mockReset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("fails over from primary to fallback RPC when primary returns 5xx", async () => {
    rpcEndpointsMock.mockReturnValue([
      "https://primary.example.com",
      "https://fallback.example.com",
    ]);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: "down" }, 503))
      .mockResolvedValueOnce(
        jsonResponse({ status: "SUCCESS", ledger: 42, latestLedger: 50 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const promise = pollTransaction(HASH, { pollIntervalMs: 10, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(50);
    const result = await promise;

    expect(result).toMatchObject({ status: "SUCCESS", ledger: 42 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toContain("primary.example.com");
    expect(fetchMock.mock.calls[1][0]).toContain("fallback.example.com");
    expect(trackFailureMock).toHaveBeenCalledWith(
      "rpc_poll_failover",
      expect.objectContaining({ hash: HASH }),
    );
  });

  it("fails over when primary throws a network error", async () => {
    rpcEndpointsMock.mockReturnValue([
      "https://primary.example.com",
      "https://fallback.example.com",
    ]);

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        jsonResponse({ status: "SUCCESS", ledger: 7, latestLedger: 10 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const promise = pollTransaction(HASH, { pollIntervalMs: 10, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(50);
    const result = await promise;

    expect(result).toMatchObject({ status: "SUCCESS", ledger: 7 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(trackFailureMock).toHaveBeenCalledWith(
      "rpc_poll_failover",
      expect.objectContaining({ hash: HASH }),
    );
  });

  it("emits SUBMITTED immediately and PENDING while confirming", async () => {
    rpcEndpointsMock.mockReturnValue(["https://primary.example.com"]);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: "NOT_FOUND" }))
      .mockResolvedValueOnce(
        jsonResponse({ status: "SUCCESS", ledger: 9, latestLedger: 12 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const statuses: Array<{ status: string; hash: string; attempt: number }> = [];
    const promise = pollTransaction(HASH, {
      pollIntervalMs: 10,
      timeoutMs: 1000,
      onStatusChange: (status, meta) =>
        statuses.push({ status, hash: meta.hash, attempt: meta.attempt }),
    });
    await vi.advanceTimersByTimeAsync(50);
    await promise;

    expect(statuses[0]).toEqual({ status: "SUBMITTED", hash: HASH, attempt: 0 });
    expect(statuses.some((s) => s.status === "PENDING")).toBe(true);
  });

  it("aborts polling when AbortSignal is triggered", async () => {
    rpcEndpointsMock.mockReturnValue(["https://primary.example.com"]);

    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const controller = new AbortController();
    const promise = pollTransaction(HASH, {
      pollIntervalMs: 10,
      timeoutMs: 1000,
      signal: controller.signal,
    });

    controller.abort();
    await expect(promise).rejects.toThrow(/abort/i);
  });
});
