import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import MediatorPanelClient from "./MediatorPanelClient";
import * as api from "@/lib/api";
import * as stroops from "@/lib/stroops";

vi.mock("@/lib/api", () => ({
  api: {
    trades: {
      get: vi.fn(),
      getEvidence: vi.fn(),
    },
  },
  isTokenValid: vi.fn(),
}));

vi.mock("@/lib/stroops", () => ({
  cngnToStroops: vi.fn((amount: number) => Math.round(amount * 10_000_000)),
  stroopsToCngn: vi.fn((s: number) => s / 10_000_000),
  formatCngn: vi.fn((s: number) => (s / 10_000_000).toFixed(2)),
}));

const mockTrade = {
  id: "trade-123",
  amountCngn: 250000,
  commodity: "Maize",
  buyerAddress: "GBUYER123",
  sellerAddress: "GSELLER456",
  buyerLossBps: 5000,
  sellerLossBps: 5000,
};

describe("MediatorPanelClient payout split preview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (api.isTokenValid as unknown as ReturnType<typeof vi.fn>).mockReturnValue(true);
    (api.api.trades.get as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(mockTrade);
    (api.api.trades.getEvidence as unknown as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  });

  it("computes 50/50 split from fetched trade amountCngn", async () => {
    render(<MediatorPanelClient disputeId="trade-123" />);

    await waitFor(() => {
      expect(api.api.trades.get).toHaveBeenCalledWith(expect.any(String), "trade-123");
    });

    expect(stroops.cngnToStroops).toHaveBeenCalledWith(250000);
    expect(screen.getByText(/125000\.00/)).toBeInTheDocument();
  });

  it("computes 70/30 split from fetched trade amountCngn", async () => {
    render(<MediatorPanelClient disputeId="trade-123" />);

    await waitFor(() => {
      expect(api.api.trades.get).toHaveBeenCalled();
    });

    expect(screen.getByText(/175000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/75000\.00/)).toBeInTheDocument();
  });

  it("rejects expired session tokens before calling backend", async () => {
    (api.isTokenValid as unknown as ReturnType<typeof vi.fn>).mockReturnValue(false);

    render(<MediatorPanelClient disputeId="trade-123" />);

    await waitFor(() => {
      expect(api.api.trades.get).not.toHaveBeenCalled();
    });
  });
});
