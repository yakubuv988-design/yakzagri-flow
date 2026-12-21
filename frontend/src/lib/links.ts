/**
 * Web <-> mobile deep-link mapping (issue #261).
 *
 * Mirror of `mobile/src/constants/links.ts`. The web app owns the canonical
 * URLs; the mobile app claims `/trades/*` and `/disputes/*` via universal /
 * app links (see frontend/public/.well-known/*). Keep the two tables in sync.
 */

import { resolveStellarNetwork } from "@/lib/stellar/broadcast";

export const APP_SCHEME = "amanavault";
export const WEB_ORIGIN = "https://amanavault.app";

export type DeepLinkScreen =
  | "TradeDetail"
  | "DisputeDetail"
  | "EvidenceCapture"
  | "TradeList"
  | "CreateTrade";

interface LinkRoute {
  screen: DeepLinkScreen;
  /** Web path matcher. */
  match: RegExp;
  /** Build the custom-scheme URL the mobile app understands. */
  toAppUrl: (params: Record<string, string>) => string;
  toParams: (m: RegExpMatchArray) => Record<string, string>;
}

const ROUTES: LinkRoute[] = [
  {
    screen: "TradeDetail",
    match: /^\/trades\/([^/?#]+)\/?$/,
    toParams: (m) => ({ tradeId: decodeURIComponent(m[1]) }),
    toAppUrl: (p) => `${APP_SCHEME}://trades/${encodeURIComponent(p.tradeId)}`,
  },
  {
    screen: "DisputeDetail",
    match: /^\/disputes\/([^/?#]+)\/?$/,
    toParams: (m) => ({ id: decodeURIComponent(m[1]) }),
    toAppUrl: (p) => `${APP_SCHEME}://disputes/${encodeURIComponent(p.id)}`,
  },
  {
    screen: "EvidenceCapture",
    match: /^\/trades\/([^/?#]+)\/evidence\/?$/,
    toParams: (m) => ({ tradeId: decodeURIComponent(m[1]) }),
    toAppUrl: (p) => `${APP_SCHEME}://evidence/${encodeURIComponent(p.tradeId)}`,
  },
  {
    screen: "CreateTrade",
    match: /^\/trades\/create\/?$/,
    toParams: () => ({}),
    toAppUrl: () => `${APP_SCHEME}://trades/create`,
  },
  {
    screen: "TradeList",
    match: /^\/trades\/?$/,
    toParams: () => ({}),
    toAppUrl: () => `${APP_SCHEME}://trades`,
  },
];

/** Web URL for a trade, used for share links and the "open in app" affordance. */
export function webUrlForTrade(tradeId: string): string {
  return `${WEB_ORIGIN}/trades/${encodeURIComponent(tradeId)}`;
}

/** Stellar network the frontend is configured against. */
export type StellarNetwork = "testnet" | "mainnet";

const STELLAR_EXPLORER_BASE: Record<StellarNetwork, string> = {
  testnet: "https://stellar.expert/explorer/testnet",
  mainnet: "https://stellar.expert/explorer/public",
};

/**
 * Resolve the active Stellar network from the public env var
 * (`NEXT_PUBLIC_STELLAR_NETWORK`), defaulting to testnet.
 *
 * Delegates to the shared `resolveStellarNetwork()` helper so that mainnet
 * (and the legacy `"public"` alias) resolve consistently across the app.
 */
export function stellarNetwork(): StellarNetwork {
  const resolved = resolveStellarNetwork();
  return resolved === "mainnet" ? "mainnet" : "testnet";
}

/**
 * Explorer URL for a Stellar transaction hash, so the trade detail page can
 * render a clickable link once a Soroban transaction is confirmed.
 */
export function stellarExplorerTxUrl(
  hash: string,
  network: StellarNetwork = stellarNetwork(),
): string {
  return `${STELLAR_EXPLORER_BASE[network]}/tx/${encodeURIComponent(hash)}`;
}

/** Deep (custom-scheme) URL for the current web path, or null if not mappable. */
export function appUrlForPath(pathname: string): string | null {
  for (const route of ROUTES) {
    const m = pathname.match(route.match);
    if (m) return route.toAppUrl(route.toParams(m));
  }
  return null;
}

/** Which app screen a web path corresponds to (null = not a deep-linkable page). */
export function screenForPath(pathname: string): DeepLinkScreen | null {
  return ROUTES.find((r) => r.match.test(pathname))?.screen ?? null;
}

/**
 * Whether the app is running in a development environment. Read lazily so the
 * check reflects the current runtime (and stays testable via env stubs).
 */
function isDevEnvironment(): boolean {
  return process.env.NODE_ENV === "development";
}

/**
 * Sanitize an external URL so it is safe to use as an `href`.
 *
 * Only `https://` URLs are permitted. In development, `http://localhost`
 * (and `http://127.0.0.1`) are also allowed for local tooling. Everything
 * else — including `javascript:`, `data:`, `vbscript:`, `file:`, and any
 * obfuscated variants (mixed case, embedded whitespace/control characters,
 * leading/trailing junk) — is rejected.
 *
 * Returns the normalized URL string when allowed, or `null` when rejected.
 */
export function sanitizeExternalUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;

  // Strip leading/trailing whitespace and any embedded control characters
  // (e.g. "java\tscript:", "java\nscript:") that browsers may ignore.
  const trimmed = raw.trim().replace(/[\u0000-\u001F\u007F\s]+/g, "");
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();

  if (protocol === "https:") {
    return parsed.toString();
  }

  if (protocol === "http:" && isDevEnvironment()) {
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") {
      return parsed.toString();
    }
  }

  return null;
}

/**
 * Ordered list of IPFS gateways used for content retrieval / failover.
 *
 * When `NEXT_PUBLIC_PINATA_GATEWAY` is configured it is tried first, followed
 * by the public Pinata gateway and the canonical ipfs.io gateway.
 */
export const IPFS_GATEWAYS: readonly string[] = (() => {
  const gateways: string[] = [];
  const configured = (process.env.NEXT_PUBLIC_PINATA_GATEWAY ?? "").trim();
  if (configured) {
    const normalized = configured.replace(/\/+$/, "");
    gateways.push(
      /^https?:\/\//i.test(normalized) ? normalized : `https://${normalized}`,
    );
  }
  gateways.push("https://gateway.pinata.cloud", "https://ipfs.io");
  return Object.freeze(gateways);
})();

/**
 * Strict CIDv0 (base58btc, 46 chars, `Qm...`) / CIDv1 (base32, `b...`)
 * matcher. Rejects slashes, whitespace, and `..` path traversal.
 */
const CID_PATTERN = /^(?:Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/;

/** Whether `cid` is a syntactically valid CIDv0/CIDv1 string. */
export function isValidCid(cid: string): boolean {
  if (typeof cid !== "string") return false;
  if (cid.includes("..") || cid.includes("/") || /\s/.test(cid)) return false;
  return CID_PATTERN.test(cid);
}

/**
 * Build a gateway URL for `cid`, selecting the gateway by `gatewayIndex`
 * (wrapped modulo the number of configured gateways) so callers can fail over.
 *
 * Throws when `cid` is not a valid CID.
 */
export function buildIpfsGatewayUrl(cid: string, gatewayIndex = 0): string {
  if (!isValidCid(cid)) {
    throw new Error(`Invalid IPFS CID: ${String(cid)}`);
  }
  const count = IPFS_GATEWAYS.length;
  const index = ((Math.trunc(gatewayIndex) % count) + count) % count;
  const gateway = IPFS_GATEWAYS[index].replace(/\/+$/, "");
  return `${gateway}/ipfs/${cid}`;
}