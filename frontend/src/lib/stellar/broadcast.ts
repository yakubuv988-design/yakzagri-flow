import { apiConfig } from "../api";
import { trackFailure } from "@/lib/analytics";
import { Networks } from "@stellar/stellar-sdk";

export type StellarNetworkName = "mainnet" | "testnet" | "futurenet";

export interface ResolvedStellarNetwork {
  network: StellarNetworkName;
  horizonUrl: string;
  passphrase: string;
  explorerBaseUrl: string;
}

const STELLAR_NETWORK_CONFIG: Record<StellarNetworkName, Omit<ResolvedStellarNetwork, "network">> = {
  mainnet: {
    horizonUrl: "https://horizon.stellar.org",
    passphrase: Networks.PUBLIC,
    explorerBaseUrl: "https://stellar.expert/explorer/public",
  },
  testnet: {
    horizonUrl: "https://horizon-testnet.stellar.org",
    passphrase: Networks.TESTNET,
    explorerBaseUrl: "https://stellar.expert/explorer/testnet",
  },
  futurenet: {
    horizonUrl: "https://horizon-futurenet.stellar.org",
    passphrase: Networks.FUTURENET,
    explorerBaseUrl: "https://stellar.expert/explorer/futurenet",
  },
};

/**
 * Resolve the Stellar network this app runs on from NEXT_PUBLIC_STELLAR_NETWORK.
 * Legacy "public" values are normalized to "mainnet". Unknown/unset values fall
 * back to "testnet".
 */
export function resolveStellarNetwork(
  rawNetwork: string | undefined = process.env.NEXT_PUBLIC_STELLAR_NETWORK,
): ResolvedStellarNetwork {
  const normalized = (rawNetwork ?? "").trim().toLowerCase();
  let network: StellarNetworkName;
  if (normalized === "mainnet" || normalized === "public") {
    network = "mainnet";
  } else if (normalized === "futurenet") {
    network = "futurenet";
  } else {
    network = "testnet";
  }
  return { network, ...STELLAR_NETWORK_CONFIG[network] };
}

export interface FeeEstimate {
  /** Most common inclusion fee charged recently, in stroops. */
  modeStroops: number;
  /** 90th percentile inclusion fee charged recently, in stroops. */
  p90Stroops: number;
}

/** Fetch recent fee recommendations from Horizon /fee_stats (#413). */
export async function fetchFeeEstimate(): Promise<FeeEstimate> {
  const url = `${resolveStellarNetwork().horizonUrl}/fee_stats`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Fee stats request failed (${response.status})`);
  }
  const body = (await response.json()) as { fee_charged: { mode: string; p90: string } };
  return {
    modeStroops: Number(body.fee_charged.mode),
    p90Stroops: Number(body.fee_charged.p90),
  };
}

/** Format a stroop amount as XLM with seven decimals (1 XLM = 10,000,000 stroops). */
export function stroopsToXlm(stroops: number): string {
  return (stroops / 10_000_000).toFixed(7);
}

export interface BroadcastResponse {
  hash: string;
}

/**
 * RPC endpoints to try in order: the configured one, then any listed in
 * NEXT_PUBLIC_STELLAR_RPC_FALLBACK_URLS (comma separated) (#418).
 */
function rpcEndpoints(): string[] {
  const primary = apiConfig.getStellarRpcUrl();
  const fallbacks = (process.env.NEXT_PUBLIC_STELLAR_RPC_FALLBACK_URLS ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => url && url !== primary);
  return [primary, ...fallbacks];
}

/**
 * Broadcast a signed transaction XDR to the Stellar RPC via `sendTransaction`.
 * A network error or a 5xx response moves on to the next endpoint, and each
 * failover is reported to analytics (#418). A 4xx or an RPC error is final.
 */
export async function broadcastTransaction(signedTxXdr: string): Promise<BroadcastResponse> {
  const endpoints = rpcEndpoints();

  for (let index = 0; index < endpoints.length; index++) {
    const hasNext = index < endpoints.length - 1;

    let submitResponse: Response;
    try {
      submitResponse = await fetch(endpoints[index], {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "sendTransaction",
          params: { transaction: signedTxXdr },
        }),
      });
    } catch (error) {
      if (!hasNext) throw error;
      trackFailure("rpc_failover", { attempt: index + 1, of: endpoints.length, status: 0 });
      continue;
    }

    if (submitResponse.status >= 500 && hasNext) {
      trackFailure("rpc_failover", { attempt: index + 1, of: endpoints.length, status: submitResponse.status });
      continue;
    }

    const submitResult = await submitResponse.json().catch(() => null);

    if (!submitResponse.ok || submitResult?.error) {
      const message =
        submitResult?.error?.message ||
        (typeof submitResult?.error === "string" ? submitResult.error : null) ||
        `Transaction submission to Stellar failed with status ${submitResponse.status}`;
      throw new Error(message);
    }

    const hash = submitResult?.result?.hash || submitResult?.result?.txHash || "";
    return { hash };
  }

  throw new Error("No Stellar RPC endpoint is configured");
}

export type PollTransactionStatus = "SUCCESS" | "FAILED" | "TIMEOUT";

export interface PollTransactionSuccess {
  status: "SUCCESS";
  hash: string;
  ledger: number;
  resultXdr?: string;
}

export interface PollTransactionFailure {
  status: "FAILED" | "TIMEOUT";
  hash: string;
  ledger?: number;
  resultXdr?: string;
  error: string;
}

export type PollTransactionResult = PollTransactionSuccess | PollTransactionFailure;

export type PollTransactionProgressStatus = "SUBMITTED" | "PENDING" | "RETRYING";

export interface PollTransactionProgressMeta {
  hash: string;
  attempt: number;
}

export interface PollTransactionOptions {
  /** Maximum total time to poll before giving up. Defaults to 30s. */
  timeoutMs?: number;
  /** Initial delay between polls. Defaults to 500ms. */
  initialDelayMs?: number;
  /** Maximum delay between polls. Defaults to 4000ms. */
  maxDelayMs?: number;
  /** Multiplier applied to the delay after each poll. Defaults to 1.5. */
  backoffFactor?: number;
  /** Optional abort signal to cancel polling. */
  signal?: AbortSignal;
  /**
   * Optional progress callback so callers can surface the transaction hash and
   * explorer link while confirmation is pending (#569).
   */
  onStatusChange?: (
    status: PollTransactionProgressStatus,
    meta: PollTransactionProgressMeta,
  ) => void;
}

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_INITIAL_DELAY_MS = 500;
const DEFAULT_MAX_DELAY_MS = 4_000;
const DEFAULT_BACKOFF_FACTOR = 1.5;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("Polling aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("Polling aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function extractErrorMessage(result: any): string {
  if (!result) return "Transaction failed";
  const status = result?.status;
  const resultXdr = result?.resultXdr;
  const errorResultXdr = result?.errorResultXdr;
  const messages: string[] = [];
  if (status) messages.push(`Transaction status: ${status}`);
  if (errorResultXdr) messages.push(`errorResultXdr: ${errorResultXdr}`);
  if (resultXdr) messages.push(`resultXdr: ${resultXdr}`);
  if (result?.resultMetaXdr) messages.push(`resultMetaXdr: ${result.resultMetaXdr}`);
  return messages.length > 0 ? messages.join("; ") : "Transaction failed";
}

/**
 * Poll Soroban RPC `getTransaction` for a submitted transaction hash until it
 * reaches a terminal state (SUCCESS/FAILED) or the timeout elapses.
 *
 * Rotates across `rpcEndpoints()` on network or 5xx errors (#569), and uses
 * bounded exponential backoff between polls.
 */
export async function pollTransaction(
  hash: string,
  options: PollTransactionOptions = {},
): Promise<PollTransactionResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const initialDelayMs = options.initialDelayMs ?? DEFAULT_INITIAL_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const backoffFactor = options.backoffFactor ?? DEFAULT_BACKOFF_FACTOR;
  const signal = options.signal;
  const onStatusChange = options.onStatusChange;

  const endpoints = rpcEndpoints();
  let endpointIndex = 0;
  let attempt = 0;

  const start = Date.now();
  let delay = initialDelayMs;
  let lastError: string | undefined;

  onStatusChange?.("SUBMITTED", { hash, attempt });

  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) {
      return {
        status: "TIMEOUT",
        hash,
        error: "Polling aborted before transaction confirmed",
      };
    }

    attempt += 1;
    const endpoint = endpoints[endpointIndex];
    const hasNext = endpointIndex < endpoints.length - 1;

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getTransaction",
          params: { hash },
        }),
        signal,
      });

      if (response.status >= 500 && hasNext) {
        trackFailure("rpc_poll_failover", {
          attempt: endpointIndex + 1,
          of: endpoints.length,
          status: response.status,
        });
        endpointIndex += 1;
        onStatusChange?.("RETRYING", { hash, attempt });
        continue;
      }

      const payload = await response.json().catch(() => null);

      if (!response.ok || payload?.error) {
        lastError =
          payload?.error?.message ||
          (typeof payload?.error === "string" ? payload.error : null) ||
          `getTransaction failed with status ${response.status}`;
      } else {
        const result = payload?.result;
        const status = result?.status;

        if (status === "SUCCESS") {
          return {
            status: "SUCCESS",
            hash,
            ledger: Number(result?.ledger ?? 0),
            resultXdr: result?.resultXdr,
          };
        }

        if (status === "FAILED") {
          return {
            status: "FAILED",
            hash,
            ledger: result?.ledger != null ? Number(result.ledger) : undefined,
            resultXdr: result?.resultXdr ?? result?.errorResultXdr,
            error: extractErrorMessage(result),
          };
        }

        onStatusChange?.("PENDING", { hash, attempt });
      }
    } catch (error) {
      if (signal?.aborted) {
        return {
          status: "TIMEOUT",
          hash,
          error: "Polling aborted before transaction confirmed",
        };
      }

      if (hasNext) {
        trackFailure("rpc_poll_failover", {
          attempt: endpointIndex + 1,
          of: endpoints.length,
          status: 0,
        });
        endpointIndex += 1;
        onStatusChange?.("RETRYING", { hash, attempt });
        continue;
      }

      lastError = error instanceof Error ? error.message : String(error);
    }

    const remaining = timeoutMs - (Date.now() - start);
    if (remaining <= 0) break;

    try {
      await sleep(Math.min(delay, remaining), signal);
    } catch {
      return {
        status: "TIMEOUT",
        hash,
        error: "Polling aborted before transaction confirmed",
      };
    }
    delay = Math.min(maxDelayMs, Math.round(delay * backoffFactor));
  }

  return {
    status: "TIMEOUT",
    hash,
    error: lastError ?? "Transaction confirmation timed out",
  };
}
