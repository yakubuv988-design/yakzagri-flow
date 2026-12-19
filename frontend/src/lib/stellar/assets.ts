/**
 * Asset configuration for Stellar-based tokens
 * Handles different asset types with their decimal precision and formatting
 */

export interface AssetInfo {
  code: string;
  issuer?: string;
  decimals: number;
  symbol: string;
  name: string;
  type: "native" | "credit_alphanum4" | "credit_alphanum12";
}

/**
 * Resolve the current application environment.
 *
 * Dev/test defaults (placeholder issuers, fake addresses) are only allowed
 * when the app is explicitly running outside production. In production we
 * fail closed: any placeholder credential is rejected rather than silently
 * shipped to users.
 */
function resolveAppEnv(): string {
  const env =
    (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_APP_ENV) ||
    (typeof process !== "undefined" && process.env?.NODE_ENV) ||
    "development";
  return String(env).toLowerCase();
}

/**
 * True when placeholder/test credentials may be used (non-production only).
 */
export const IS_NON_PRODUCTION_ENV: boolean = resolveAppEnv() !== "production";

/**
 * Placeholder issuer values that must never reach production paths.
 */
const PLACEHOLDER_ISSUER_PATTERN = /^(EXAMPLE_ISSUER_ADDRESS|GEXAMPLEMEDIATORPUBLICKEY1|EXAMPLE.*|.*EXAMPLE.*)$/i;

/**
 * Detect whether an issuer string is a known placeholder/test credential.
 */
export function isPlaceholderIssuer(issuer: string | undefined | null): boolean {
  if (!issuer) return false;
  return PLACEHOLDER_ISSUER_PATTERN.test(issuer.trim());
}

/**
 * Common Stellar assets used in the application.
 *
 * The NGN entry is a dev/test placeholder. It is only registered when the
 * app is running outside production; in production the placeholder issuer is
 * omitted so it cannot be used as a real credential.
 */
export const STELLAR_ASSETS: Record<string, AssetInfo> = {
  XLM: {
    code: "XLM",
    decimals: 7,
    symbol: "XLM",
    name: "Stellar Lumens",
    type: "native",
  },
  USDC: {
    code: "USDC",
    issuer: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", // Circle USDC on Stellar
    decimals: 7,
    symbol: "USDC",
    name: "USD Coin",
    type: "credit_alphanum4",
  },
  EURC: {
    code: "EURC",
    issuer: "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2", // Circle EURC on Stellar
    decimals: 7,
    symbol: "EURC",
    name: "Euro Coin",
    type: "credit_alphanum4",
  },
  // Nigerian Naira token (dev/test placeholder - replace with actual issuer)
  ...(IS_NON_PRODUCTION_ENV
    ? {
        NGN: {
          code: "NGN",
          issuer: "EXAMPLE_ISSUER_ADDRESS", // Replace with actual issuer
          decimals: 7,
          symbol: "NGN",
          name: "Nigerian Naira",
          type: "credit_alphanum4" as const,
        },
      }
    : {}),
  // cNGN (Nigerian Naira stablecoin) — issuer supplied via environment config
  ...(typeof process !== "undefined" && process.env?.NEXT_PUBLIC_NGN_ISSUER?.trim()
    ? {
        cNGN: {
          code: "cNGN",
          issuer: process.env.NEXT_PUBLIC_NGN_ISSUER.trim(),
          decimals: 7,
          symbol: "cNGN",
          name: "Compliant Nigerian Naira",
          type: "credit_alphanum4" as const,
        },
      }
    : {}),
};

/**
 * Default asset when none is specified
 */
export const DEFAULT_ASSET: AssetInfo = STELLAR_ASSETS.XLM;

/** Canonical Stellar network names supported by the application. */
export type StellarNetwork = "mainnet" | "testnet" | "futurenet";

/** Horizon base URLs by canonical network, for account lookups (#416). */
const HORIZON_BASE_URLS: Record<StellarNetwork, string> = {
  mainnet: "https://horizon.stellar.org",
  testnet: "https://horizon-testnet.stellar.org",
  futurenet: "https://horizon-futurenet.stellar.org",
};

/**
 * Resolve the configured Stellar network to its canonical name.
 *
 * Accepts the legacy `"public"` alias and normalizes it to `"mainnet"`.
 * Unknown or unset values fall back to `"testnet"`.
 */
export function resolveStellarNetwork(
  raw: string | undefined | null = typeof process !== "undefined"
    ? process.env?.NEXT_PUBLIC_STELLAR_NETWORK
    : undefined,
): StellarNetwork {
  const normalized = String(raw ?? "").trim().toLowerCase();
  if (normalized === "mainnet" || normalized === "public") return "mainnet";
  if (normalized === "futurenet") return "futurenet";
  return "testnet";
}

/**
 * True when `accountId` has an established trustline for `asset`. Native XLM and
 * assets without an issuer need none. A missing account has no trustlines.
 * Throws on other Horizon errors, so callers can say "could not verify" rather
 * than "missing trustline" (#416).
 */
export async function hasTrustline(
  accountId: string,
  asset: AssetInfo,
  network: StellarNetwork | "public",
): Promise<boolean> {
  if (asset.type === "native" || !asset.issuer) return true;

  const resolved = resolveStellarNetwork(network);
  const response = await fetch(
    `${HORIZON_BASE_URLS[resolved]}/accounts/${encodeURIComponent(accountId)}`,
  );
  if (response.status === 404) return false;
  if (!response.ok) {
    throw new Error(`Trustline lookup failed (${response.status})`);
  }

  const account = (await response.json()) as {
    balances: Array<{ asset_type: string; asset_code?: string; asset_issuer?: string }>;
  };
  return account.balances.some(
    (balance) => balance.asset_code === asset.code && balance.asset_issuer === asset.issuer,
  );
}

/**
 * Get asset info by code, with fallback to default.
 *
 * In production, placeholder issuers are stripped so they cannot be used as
 * real credentials. If a known asset resolves to a placeholder issuer in
 * production, the issuer is dropped (fail closed).
 */
export function getAssetInfo(code: string | null | undefined): AssetInfo {
  if (!code) return DEFAULT_ASSET;
  const asset = STELLAR_ASSETS[code.toUpperCase()];
  if (asset) {
    if (!IS_NON_PRODUCTION_ENV && isPlaceholderIssuer(asset.issuer)) {
      return { ...asset, issuer: undefined };
    }
    return asset;
  }
  return {
    code: code.toUpperCase(),
    decimals: 7, // Default to 7 decimals for Stellar assets
    symbol: code.toUpperCase(),
    name: code,
    type: "credit_alphanum4",
  };
}

/**
 * Parse asset identifier string in format "CODE:ISSUER" or just "CODE"
 */
export function parseAssetIdentifier(identifier: string): {
  code: string;
  issuer?: string;
} {
  const parts = identifier.split(":");
  return {
    code: parts[0],
    issuer: parts[1],
  };
}

/**
 * Format asset identifier for display
 */
export function formatAssetIdentifier(code: string, issuer?: string): string {
  if (code === "XLM" || !issuer) return code;
  return `${code}:${issuer.slice(0, 4)}...${issuer.slice(-4)}`;
}

/**
 * Check if asset is native XLM
 */
export function isNativeAsset(code: string): boolean {
  return code.toUpperCase() === "XLM";
}

/**
 * Get the divisor for converting stroops to human-readable amount
 */
export function getAssetDivisor(decimals: number): bigint {
  return BigInt(10) ** BigInt(decimals);
}

/**
 * Group a non-negative BigInt string representation with thousands separators.
 * This avoids `Number(bigint)` which loses precision past `Number.MAX_SAFE_INTEGER`.
 */
function groupBigIntString(value: bigint): string {
  const sign = value < 0n ? "-" : "";
  const digits = (value < 0n ? -value : value).toString();
  // Insert commas every 3 digits from the right
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Convert stroops/smallest unit to human-readable amount.
 *
 * Pure BigInt + string math — never goes through IEEE-754 `Number`, so it is
 * exact for the full Int64 range (up to 922337203685.4775807 with 7 decimals).
 */
export function stroopsToAmount(stroops: string | bigint, decimals: number): string {
  const stroopsValue = typeof stroops === "string" ? BigInt(stroops) : stroops;
  const negative = stroopsValue < 0n;
  const abs = negative ? -stroopsValue : stroopsValue;
  const divisor = getAssetDivisor(decimals);
  const whole = abs / divisor;
  const frac = abs % divisor;

  // Format with proper decimal places, trimming trailing zeros
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");

  const magnitude =
    fracStr.length > 0
      ? `${groupBigIntString(whole)}.${fracStr}`
      : groupBigIntString(whole);

  return negative && magnitude !== "0" ? `-${magnitude}` : magnitude;
}

/**
 * Convert human-readable amount to stroops/smallest unit.
 *
 * Splits the input into integer and fractional parts and uses pure BigInt math
 * — never multiplying through a `Number` intermediate — so large amounts up to
 * Int64 max are exact.
 */
export function amountToStroops(amount: string, decimals: number): string {
  // Remove commas and whitespace
  const cleaned = amount.replace(/[,\s]/g, "");

  // Normalize scientific notation (e.g. "1e-5", "1.5E+3") to plain decimal
  let normalized = cleaned;
  if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(cleaned)) {
    const match = /^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(cleaned);
    if (!match) {
      throw new SyntaxError(`Invalid amount: ${amount}`);
    }
    const [, sign, intPart, fracPart = "", expStr] = match;
    const exp = parseInt(expStr, 10);
    const digits = intPart + fracPart;
    const pointPos = intPart.length + exp;
    if (pointPos <= 0) {
      normalized = `${sign}0.${"0".repeat(-pointPos)}${digits}`;
    } else if (pointPos >= digits.length) {
      normalized = `${sign}${digits}${"0".repeat(pointPos - digits.length)}`;
    } else {
      normalized = `${sign}${digits.slice(0, pointPos)}.${digits.slice(pointPos)}`;
    }
  }

  // Validate strict decimal format before calling BigInt
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) {
    throw new SyntaxError(`Invalid amount: ${amount}`);
  }

  const negative = normalized.startsWith("-");
  const unsigned = normalized.replace(/^[+-]/, "");

  // Split into whole and fractional parts
  const parts = unsigned.split(".");
  const whole = parts[0] || "0";
  const frac = parts[1] || "";

  // Pad or truncate fractional part to match decimals
  const paddedFrac = frac.padEnd(decimals, "0").slice(0, decimals);

  // Combine and convert to stroops using pure BigInt arithmetic
  const magnitude =
    BigInt(whole) * getAssetDivisor(decimals) +
    (decimals > 0 ? BigInt(paddedFrac || "0") : 0n);

  const stroopsValue = negative ? -magnitude : magnitude;
  return stroopsValue.toString();
}

/**
 * Format amount with asset symbol
 */
export function formatAmountWithAsset(
  stroops: string | bigint,
  assetCode: string,
  decimals?: number
): string {
  const asset = getAssetInfo(assetCode);
  const decimalPlaces = decimals ?? asset.decimals;
  const amount = stroopsToAmount(stroops, decimalPlaces);
  
  return `${amount} ${asset.symbol}`;
}

/**
 * Validate amount string format
 */
export function validateAmountFormat(amount: string, decimals: number): {
  valid: boolean;
  error?: string;
} {
  const cleaned = amount.replace(/[,\s]/g, "");
  
  // Check if empty
  if (!cleaned) {
    return { valid: false, error: "Amount is required" };
  }
  
  // Check for valid number format
  const numberRegex = /^\d+(\.\d*)?$/;
  if (!numberRegex.test(cleaned)) {
    return { valid: false, error: "Invalid number format" };
  }
  
  // Check decimal places
  const parts = cleaned.split(".");
  if (parts[1] && parts[1].length > decimals) {
    return {
      valid: false,
      error: `Maximum ${decimals} decimal places allowed`,
    };
  }
  
  // Check if amount is positive
  const value = parseFloat(cleaned);
  if (value <= 0) {
    return { valid: false, error: "Amount must be greater than zero" };
  }
  
  return { valid: true };
}

/**
 * Validate amount is within range
 */
export function validateAmountRange(
  stroops: string | bigint,
  min: string | bigint,
  max: string | bigint
): {
  valid: boolean;
  error?: string;
} {
  const value = typeof stroops === "string" ? BigInt(stroops) : stroops;
  const minValue = typeof min === "string" ? BigInt(min) : min;
  const maxValue = typeof max === "string" ? BigInt(max) : max;
  
  if (value < minValue) {
    return { valid: false, error: "Amount is below minimum" };
  }
  
  if (value > maxValue) {
    return { valid: false, error: "Amount exceeds maximum" };
  }
  
  return { valid: true };
}

// ─── Path payment (strict-receive) quotes ────────────────────────────────────

export const SLIPPAGE_OPTIONS = [0.5, 1, 2] as const;
export type SlippageTolerance = (typeof SLIPPAGE_OPTIONS)[number];

export interface PathQuote {
  /** Amount of source asset required to receive `destinationAmount` */
  sourceAmount: string;
  destinationAmount: string;
  /** Destination units received per 1 unit of source asset */
  rate: number;
  /** Maximum source amount to send after applying slippage (sendMax) */
  maxSourceAmount: string;
  /** Intermediate assets hopped through (excludes source and destination) */
  hops: string[];
}

export function getHorizonUrl(): string {
  const configured =
    (typeof process !== "undefined" && process.env?.NEXT_PUBLIC_HORIZON_URL?.trim()) || "";
  if (configured) return configured.replace(/\/$/, "");
  return HORIZON_BASE_URLS[resolveStellarNetwork()];
}

/** Apply slippage to the source amount (sendMax = source * (1 + pct/100)), 7dp, exact BigInt math. */
export function applySlippage(sourceAmount: string, slippagePct: number, decimals = 7): string {
  const stroops = BigInt(amountToStroops(sourceAmount, decimals));
  const bps = BigInt(Math.round(slippagePct * 100));
  const max = (stroops * (10000n + bps) + 9999n) / 10000n; // round up
  return stroopsToAmount(max, decimals).replace(/,/g, "");
}

function assetParams(prefix: string, asset: AssetInfo): Record<string, string> {
  if (asset.type === "native" || asset.code === "XLM") {
    return { [`${prefix}_asset_type`]: "native" };
  }
  return {
    [`${prefix}_asset_type`]: asset.code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
    [`${prefix}_asset_code`]: asset.code,
    [`${prefix}_asset_issuer`]: asset.issuer ?? "",
  };
}

/**
 * Query Horizon `/paths/strict-receive` and return the cheapest path.
 * Returns null when no path exists.
 */
export async function fetchStrictReceiveQuote(params: {
  sourceAsset: AssetInfo;
  destinationAsset: AssetInfo;
  destinationAmount: string;
  slippagePct: number;
  horizonUrl?: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<PathQuote | null> {
  const { sourceAsset, destinationAsset, destinationAmount, slippagePct, signal } = params;
  const validation = validateAmountFormat(destinationAmount, destinationAsset.decimals);
  if (!validation.valid) throw new Error(validation.error);

  const qs = new URLSearchParams({
    source_assets:
      sourceAsset.type === "native" || sourceAsset.code === "XLM"
        ? "native"
        : `${sourceAsset.code}:${sourceAsset.issuer ?? ""}`,
    destination_amount: destinationAmount.replace(/[,\s]/g, ""),
    ...assetParams("destination", destinationAsset),
  });
  const base = params.horizonUrl ?? getHorizonUrl();
  const res = await (params.fetchImpl ?? fetch)(`${base}/paths/strict-receive?${qs}`, { signal });
  if (!res.ok) throw new Error(`Horizon path query failed (${res.status})`);

  const body = (await res.json()) as {
    _embedded?: {
      records?: Array<{
        source_amount: string;
        destination_amount: string;
        path: Array<{ asset_type: string; asset_code?: string }>;
      }>;
    };
  };
  const records = body._embedded?.records ?? [];
  if (records.length === 0) return null;

  const best = records.reduce((a, b) =>
    BigInt(amountToStroops(b.source_amount, 7)) < BigInt(amountToStroops(a.source_amount, 7)) ? b : a,
  );
  const src = parseFloat(best.source_amount);
  const dst = parseFloat(best.destination_amount);
  return {
    sourceAmount: best.source_amount,
    destinationAmount: best.destination_amount,
    rate: src > 0 ? dst / src : 0,
    maxSourceAmount: applySlippage(best.source_amount, slippagePct),
    hops: best.path.map((p) => (p.asset_type === "native" ? "XLM" : (p.asset_code ?? "?"))),
  };
}
