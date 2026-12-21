import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";

export type CurrencyDisplay = "cNGN" | "NGN" | "USDC" | "XLM";

interface UIState {
  sidebarCollapsed: boolean;
  currencyDisplay: CurrencyDisplay;
  toggleSidebar: () => void;
  setCurrency: (currency: CurrencyDisplay) => void;
  resetDefaults: () => void;
}

const defaultState = {
  sidebarCollapsed: false,
  currencyDisplay: "cNGN" as CurrencyDisplay,
};

const memoryStorage: StateStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
};

const safeStorage: StateStorage = {
  getItem: (name) => {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return memoryStorage.getItem(name);
      }
      return window.localStorage.getItem(name);
    } catch {
      return memoryStorage.getItem(name);
    }
  },
  setItem: (name, value) => {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        memoryStorage.setItem(name, value);
        return;
      }
      window.localStorage.setItem(name, value);
    } catch {
      memoryStorage.setItem(name, value);
    }
  },
  removeItem: (name) => {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        memoryStorage.removeItem(name);
        return;
      }
      window.localStorage.removeItem(name);
    } catch {
      memoryStorage.removeItem(name);
    }
  },
};

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      ...defaultState,
      toggleSidebar: () =>
        set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setCurrency: (currency) => set({ currencyDisplay: currency }),
      resetDefaults: () => set(defaultState),
    }),
    {
      name: "amana-ui-storage",
      storage: createJSONStorage(() => safeStorage),
    },
  ),
);
