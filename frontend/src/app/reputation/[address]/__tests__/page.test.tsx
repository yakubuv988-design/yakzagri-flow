import { render, screen, fireEvent } from "@testing-library/react";
import UserReputationPage from "../page";

const mockGet = jest.fn();
const mockToDataURL = jest.fn();

jest.mock("next/navigation", () => ({ useParams: () => ({ address: "GABC" }) }));
jest.mock("@/lib/api", () => ({
  api: { reputation: { getUserReputation: (...a: unknown[]) => mockGet(...a) } },
}));
jest.mock("qrcode", () => ({
  __esModule: true,
  default: { toDataURL: (...a: unknown[]) => mockToDataURL(...a) },
}));

const base = { trustScore: 90, totalTrades: 5, completedTrades: 4, disputedTrades: 1, successRate: 80, history: [] };

describe("UserReputationPage cooperative badge", () => {
  it("shows name, registration id, checkmark and tooltip when verified", async () => {
    mockGet.mockResolvedValue({
      ...base,
      cooperative: { name: "AFAN", registrationId: "AF-123", verified: true, verificationSource: "AFAN registry", accreditationDate: "2024-03-01" },
    });
    render(<UserReputationPage />);
    const badge = await screen.findByTestId("cooperative-badge");
    expect(badge).toHaveTextContent("AFAN");
    expect(badge).toHaveTextContent("AF-123");
    expect(screen.getByRole("img", { name: /verified/i })).toBeInTheDocument();
    expect(badge.getAttribute("title")).toContain("AFAN registry");
  });

  it("handles independent producers gracefully", async () => {
    mockGet.mockResolvedValue(base);
    render(<UserReputationPage />);
    expect(await screen.findByTestId("cooperative-badge-independent")).toBeInTheDocument();
  });

  it("omits the checkmark when unverified", async () => {
    mockGet.mockResolvedValue({ ...base, cooperative: { name: "RIFAN", verified: false } });
    render(<UserReputationPage />);
    await screen.findByTestId("cooperative-badge");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

describe("UserReputationPage printable trust certificate", () => {
  beforeEach(() => {
    mockToDataURL.mockReset();
    mockToDataURL.mockResolvedValue("data:image/png;base64,QRDATA");
  });

  it("renders a print certificate action and generates a QR code for the reputation URL", async () => {
    mockGet.mockResolvedValue(base);
    render(<UserReputationPage />);
    await screen.findByTestId("cooperative-badge-independent");

    const printButton = screen.getByRole("button", { name: /print certificate/i });
    expect(printButton).toBeInTheDocument();

    fireEvent.click(printButton);

    const qrImage = await screen.findByTestId("certificate-qr");
    expect(qrImage).toHaveAttribute("src", "data:image/png;base64,QRDATA");
    expect(mockToDataURL).toHaveBeenCalledWith(
      expect.stringContaining("/reputation/GABC"),
      expect.any(Object),
    );
  });

  it("renders certificate content with address, score factors and verification timestamp", async () => {
    mockGet.mockResolvedValue(base);
    render(<UserReputationPage />);
    await screen.findByTestId("cooperative-badge-independent");

    fireEvent.click(screen.getByRole("button", { name: /print certificate/i }));

    const certificate = await screen.findByTestId("trust-certificate");
    expect(certificate).toHaveTextContent("GABC");
    expect(certificate.querySelector(".stellar-address")).toHaveTextContent("GABC");
    expect(certificate).toHaveTextContent("90");
    expect(certificate).toHaveTextContent("80%");
    expect(certificate).toHaveTextContent(/verified/i);
  });
});
