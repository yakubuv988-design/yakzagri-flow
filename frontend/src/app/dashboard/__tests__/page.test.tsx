import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import DashboardPage from "@/app/dashboard/page";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useUIStore } from "@/store/uiStore";

jest.mock("@/hooks/useAuth");
jest.mock("@/lib/api", () => ({
  api: { trades: { getStats: jest.fn(), list: jest.fn() } },
  ApiError: class ApiError extends Error {},
}));

const mockUseAuth = useAuth as jest.MockedFunction<typeof useAuth>;
const mockGetStats = api.trades.getStats as jest.MockedFunction<typeof api.trades.getStats>;
const mockListTrades = api.trades.list as jest.MockedFunction<typeof api.trades.list>;

function makeTrade(status: string, tradeId: string) {
  return {
    tradeId,
    buyerAddress: "buyer",
    sellerAddress: "seller",
    amountCngn: "100",
    buyerLossBps: 0,
    sellerLossBps: 0,
    status,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

describe("Dashboard completed trade count", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useUIStore.setState({ currencyDisplay: "USDC" });
    mockUseAuth.mockReturnValue({ token: "token", isAuthenticated: true } as ReturnType<typeof useAuth>);
    mockGetStats.mockResolvedValue({ totalTrades: 5, totalVolume: 500, openTrades: 1 });
    mockListTrades
      .mockResolvedValueOnce({
        items: [
          makeTrade("PENDING", "a"),
          makeTrade("DISPUTED", "b"),
          makeTrade("SETTLED", "c"),
        ],
        pagination: { page: 1, limit: 100, total: 5, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        items: [makeTrade("IN_DELIVERY", "d"), makeTrade("SETTLED", "e")],
        pagination: { page: 2, limit: 100, total: 5, totalPages: 2 },
      });
  });

  it("counts settled trades rather than subtracting open trades from total", async () => {
    render(<DashboardPage />);

    await waitFor(() => expect(mockListTrades).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("2", { exact: true })).toBeInTheDocument();
  });

  it("retries in place without reloading the page", async () => {
    const reloadSpy = jest.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, reload: reloadSpy },
      writable: true,
    });

    mockGetStats.mockRejectedValueOnce(new Error("boom"));
    mockGetStats.mockResolvedValueOnce({ totalTrades: 5, totalVolume: 500, openTrades: 1 });

    render(<DashboardPage />);

    const retryButton = await screen.findByRole("button", { name: /try again/i });
    fireEvent.click(retryButton);

    await waitFor(() => expect(mockGetStats).toHaveBeenCalledTimes(2));
    expect(reloadSpy).not.toHaveBeenCalled();
  });

  it("renders Total Volume using the selected currency display", async () => {
    useUIStore.setState({ currencyDisplay: "NGN" });

    render(<DashboardPage />);

    expect(await screen.findByText(/₦/)).toBeInTheDocument();
  });
});