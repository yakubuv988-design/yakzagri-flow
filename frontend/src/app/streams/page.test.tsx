import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import StreamsPage from "./page";

const mockUseAuth = jest.fn();
const mockStreamsList = jest.fn();
const mockAdminStreamsList = jest.fn();

jest.mock("@/hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock("@/lib/api", () => ({
  api: {
    streams: {
      list: (...args: unknown[]) => mockStreamsList(...args),
    },
    adminStreams: {
      list: (...args: unknown[]) => mockAdminStreamsList(...args),
    },
  },
}));

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

const sampleStreams = [
  {
    id: "stream-1",
    token: "XLM",
    amount: "1000",
    claimed: "250",
    status: "active",
    startAt: "2024-01-01T00:00:00.000Z",
    endAt: "2024-12-31T00:00:00.000Z",
  },
  {
    id: "stream-2",
    token: "USDC",
    amount: "500",
    claimed: "500",
    status: "completed",
    startAt: "2023-01-01T00:00:00.000Z",
    endAt: "2023-12-31T00:00:00.000Z",
  },
];

describe("StreamsPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStreamsList.mockResolvedValue({ data: sampleStreams });
    mockAdminStreamsList.mockResolvedValue({ data: sampleStreams });
  });

  it("renders a regular trader's own streams with links and progress", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "user-1", role: "buyer" },
      canAccessAdmin: false,
      isLoading: false,
    });

    render(<StreamsPage />);

    await waitFor(() => expect(mockStreamsList).toHaveBeenCalled());
    expect(mockAdminStreamsList).not.toHaveBeenCalled();

    expect(await screen.findByText(/stream-1/i)).toBeInTheDocument();
    expect(screen.getByText(/stream-2/i)).toBeInTheDocument();
    expect(screen.getAllByRole("link")[0]).toHaveAttribute(
      "href",
      "/streams/stream-1"
    );
  });

  it("renders the admin streams path for admins", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "admin-1", role: "admin" },
      canAccessAdmin: true,
      isLoading: false,
    });

    render(<StreamsPage />);

    await waitFor(() => expect(mockAdminStreamsList).toHaveBeenCalled());
    expect(mockStreamsList).not.toHaveBeenCalled();
    expect(await screen.findByText(/stream-1/i)).toBeInTheDocument();
  });

  it("filters streams by status tab", async () => {
    mockUseAuth.mockReturnValue({
      user: { id: "user-1", role: "seller" },
      canAccessAdmin: false,
      isLoading: false,
    });

    render(<StreamsPage />);
    await screen.findByText(/stream-1/i);

    await userEvent.click(screen.getByRole("tab", { name: /completed/i }));

    expect(screen.queryByText(/stream-1/i)).not.toBeInTheDocument();
    expect(screen.getByText(/stream-2/i)).toBeInTheDocument();
  });
});
