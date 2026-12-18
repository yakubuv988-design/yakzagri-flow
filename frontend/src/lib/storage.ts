/**
 * Centralized storage helpers with a namespaced key convention.
 *
 * All persistent keys should live under the `amana:` namespace so they can be
 * cleared together on wallet disconnect. Legacy `eziagric:` keys are migrated
 * lazily on read.
 */

export const STORAGE_NAMESPACE = "amana:";

/**
 * Keys that contain user-sensitive data and must be cleared when the wallet
 * disconnects.
 */
export const SENSITIVE_STORAGE_KEYS = [
  "amana:recent-searches",
  "amana:recentSearches",
  "amana:auth",
  "amana:session",
  "amana:wallet",
  "amana:profile",
  "amana:notifications",
  "amana:drafts",
] as const;

/** Legacy keys that should be migrated to the `amana:` namespace. */
const LEGACY_KEY_MAP: Record<string, string> = {
  "eziagric:recentSearches": "amana:recent-searches",
};

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

/**
 * Read a value from localStorage, transparently migrating legacy keys.
 */
export function getStorageItem(key: string): string | null {
  if (!isBrowser()) return null;

  try {
    const value = window.localStorage.getItem(key);
    if (value !== null) return value;

    const legacyKey = Object.keys(LEGACY_KEY_MAP).find(
      (legacy) => LEGACY_KEY_MAP[legacy] === key,
    );
    if (legacyKey) {
      const legacyValue = window.localStorage.getItem(legacyKey);
      if (legacyValue !== null) {
        window.localStorage.setItem(key, legacyValue);
        window.localStorage.removeItem(legacyKey);
        return legacyValue;
      }
    }
  } catch {
    // Ignore storage access errors (private mode, quota, etc.)
  }

  return null;
}

/**
 * Write a value to localStorage.
 */
export function setStorageItem(key: string, value: string): void {
  if (!isBrowser()) return;

  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Remove a value from localStorage.
 */
export function removeStorageItem(key: string): void {
  if (!isBrowser()) return;

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * Clear all sensitive keys (and any legacy equivalents) from localStorage.
 * Call this when the user disconnects their wallet.
 */
export function clearSensitiveStorage(): void {
  if (!isBrowser()) return;

  try {
    for (const key of SENSITIVE_STORAGE_KEYS) {
      window.localStorage.removeItem(key);
    }
    for (const legacyKey of Object.keys(LEGACY_KEY_MAP)) {
      window.localStorage.removeItem(legacyKey);
    }
  } catch {
    // Ignore storage access errors
  }
}
