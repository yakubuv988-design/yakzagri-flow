import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface WalletState {
  publicKey: string | null;
  network: string;
  balances: Record<string, string>;
  isConnected: boolean;
  isConnecting: boolean;
  connect: (publicKey: string, network: string) => void;
  disconnect: () => void;
  setBalances: (balances: Record<string, string>) => void;
  reset: () => void;
}

const WALLET_STORAGE_KEY = 'amana_wallet_store';
const memoryStorage = new Map<string, string>();

/**
 * Storage for the wallet session: localStorage, then sessionStorage, then memory (#414).
 * Hardened browsers can block or partition localStorage, so each tier is probed with a
 * write before it is used. The memory tier keeps the store working, but the session
 * is then lost on reload.
 */
function resolveWalletStorage(): Storage {
  if (typeof window !== 'undefined') {
    for (const pick of [() => window.localStorage, () => window.sessionStorage]) {
      try {
        const candidate = pick();
        const probeKey = '__amana_storage_probe__';
        candidate.setItem(probeKey, '1');
        candidate.removeItem(probeKey);
        return candidate;
      } catch {
        // Blocked or unavailable: try the next tier.
      }
    }
  }

  return {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memoryStorage.set(key, value);
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
  } as unknown as Storage;
}

/**
 * Remove the persisted wallet session from every storage tier so a reload cannot
 * rehydrate a stale wallet (#558). Each tier is cleared independently because a
 * hardened browser may block one while allowing another.
 */
function clearWalletStorage(): void {
  memoryStorage.delete(WALLET_STORAGE_KEY);
  if (typeof window === 'undefined') return;
  for (const pick of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      pick().removeItem(WALLET_STORAGE_KEY);
    } catch {
      // storage unavailable; continue clearing the remaining tiers
    }
  }
}

export const useWalletStore = create<WalletState>()(
  persist(
    (set) => ({
      publicKey: null,
      network: 'public',
      balances: {},
      isConnected: false,
      isConnecting: false,

      connect: (publicKey: string, network: string) => {
        set({
          publicKey,
          network,
          isConnected: true,
          isConnecting: false,
        });
      },

      // One synchronous set clears the key, balances and network, so the persisted copy
      // is rewritten without them (#420). Also purges every storage tier (#558).
      disconnect: () => {
        set({
          publicKey: null,
          network: 'public',
          balances: {},
          isConnected: false,
          isConnecting: false,
        });
        clearWalletStorage();
      },

      setBalances: (balances: Record<string, string>) => {
        set({ balances });
      },

      reset: () => {
        set({
          publicKey: null,
          network: 'public',
          balances: {},
          isConnected: false,
          isConnecting: false,
        });
      },
    }),
    {
      name: WALLET_STORAGE_KEY,
      storage: createJSONStorage(resolveWalletStorage),
      partialize: (state) => ({
        publicKey: state.publicKey,
        network: state.network,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.publicKey) {
          state.isConnected = true;
        }
      },
    }
  )
);
