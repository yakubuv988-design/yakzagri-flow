import { beforeEach, describe, expect, it, vi } from 'vitest';

const STORAGE_KEY = 'amana_wallet_store';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

describe('useWalletStore.disconnect', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.stubGlobal('sessionStorage', createMemoryStorage());
  });

  it('clears the wallet store key from localStorage, sessionStorage, and memoryStorage', async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { publicKey: 'GABC', network: 'TESTNET' } }));
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state: { publicKey: 'GABC', network: 'TESTNET' } }));

    const { useWalletStore } = await import('../stores/walletStore');
    useWalletStore.setState({ publicKey: 'GABC', network: 'TESTNET' });

    useWalletStore.getState().disconnect();

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(useWalletStore.getState().publicKey).toBeNull();
    expect(useWalletStore.getState().network).toBeNull();
  });
});
