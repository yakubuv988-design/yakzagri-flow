import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const registerMock = vi.fn();

function setupWindow(readyState: DocumentReadyState) {
  Object.defineProperty(document, "readyState", {
    configurable: true,
    value: readyState,
  });

  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: registerMock,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      controller: null,
    },
  });
}

describe("registerServiceWorker", () => {
  beforeEach(() => {
    vi.resetModules();
    registerMock.mockReset();
    registerMock.mockResolvedValue({});
    setupWindow("loading");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("registers /sw.js immediately when document.readyState is complete", async () => {
    setupWindow("complete");
    const { registerServiceWorker } = await import("../register-sw");

    registerServiceWorker();

    expect(registerMock).toHaveBeenCalledWith("/sw.js");
  });

  it("waits for the load event when document.readyState is loading", async () => {
    setupWindow("loading");
    const { registerServiceWorker } = await import("../register-sw");

    registerServiceWorker();
    expect(registerMock).not.toHaveBeenCalled();

    window.dispatchEvent(new Event("load"));
    expect(registerMock).toHaveBeenCalledWith("/sw.js");
  });

  it("does not attach duplicate listeners on repeated calls", async () => {
    setupWindow("complete");
    const addEventListenerSpy = vi.spyOn(window, "addEventListener");
    const { registerServiceWorker } = await import("../register-sw");

    registerServiceWorker();
    registerServiceWorker();

    const onlineCalls = addEventListenerSpy.mock.calls.filter(
      ([event]) => event === "online",
    );
    expect(onlineCalls.length).toBeLessThanOrEqual(1);
  });
});
