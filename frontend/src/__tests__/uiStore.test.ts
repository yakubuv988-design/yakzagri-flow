import { describe, it, expect, beforeEach, afterEach, jest } from "@jest/globals";
import { useUIStore } from "@/stores/uiStore";

describe("UI Store", () => {
  beforeEach(() => {
    useUIStore.getState().resetDefaults();
    localStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("should toggle sidebar", () => {
    const initialState = useUIStore.getState().sidebarCollapsed;
    useUIStore.getState().toggleSidebar();
    expect(useUIStore.getState().sidebarCollapsed).toBe(!initialState);
  });

  it("should switch currency", () => {
    useUIStore.getState().setCurrency("NGN");
    expect(useUIStore.getState().currencyDisplay).toBe("NGN");
  });

  it("should support all currency display values", () => {
    const currencies = ["cNGN", "NGN", "USDC", "XLM"] as const;
    for (const currency of currencies) {
      useUIStore.getState().setCurrency(currency);
      expect(useUIStore.getState().currencyDisplay).toBe(currency);
    }
  });

  it("should persist state to localStorage", () => {
    useUIStore.getState().toggleSidebar();
    useUIStore.getState().setCurrency("NGN");

    const stored = localStorage.getItem("amana-ui-storage");
    expect(stored).toBeTruthy();
    if (stored) {
      const parsed = JSON.parse(stored);
      expect(parsed.state.sidebarCollapsed).toBe(true);
      expect(parsed.state.currencyDisplay).toBe("NGN");
      expect(parsed.state.theme).toBeUndefined();
    }
  });

  it("should not throw when localStorage is blocked", () => {
    const getItemSpy = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    const setItemSpy = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(() => {
      useUIStore.getState().setCurrency("XLM");
      useUIStore.getState().toggleSidebar();
    }).not.toThrow();
    expect(useUIStore.getState().currencyDisplay).toBe("XLM");

    getItemSpy.mockRestore();
    setItemSpy.mockRestore();
  });

  it("should not expose a theme mechanism", () => {
    expect((useUIStore.getState() as Record<string, unknown>).theme).toBeUndefined();
    expect((useUIStore.getState() as Record<string, unknown>).setTheme).toBeUndefined();
  });

  it("should reset to defaults", () => {
    useUIStore.getState().toggleSidebar();
    useUIStore.getState().setCurrency("NGN");

    useUIStore.getState().resetDefaults();

    expect(useUIStore.getState().sidebarCollapsed).toBe(false);
    expect(useUIStore.getState().currencyDisplay).toBe("cNGN");
  });
});
