import { render, screen, waitFor } from "@testing-library/react";
import AdminLayout from "../layout";
import { useAdmin } from "@/hooks/useAdmin";

const mockReplace = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("@/hooks/useAdmin");
jest.mock("@/components/LoadingState", () => ({
  LoadingState: () => <div data-testid="loading-state">Loading...</div>,
}));
jest.mock("@/components/ErrorBoundary", () => ({
  ErrorBoundary: ({
    children,
    backHref,
    backLabel,
  }: {
    children: React.ReactNode;
    backHref?: string;
    backLabel?: string;
  }) => (
    <div data-testid="error-boundary" data-back-href={backHref} data-back-label={backLabel}>
      {children}
    </div>
  ),
}));

const mockUseAdmin = useAdmin as jest.MockedFunction<typeof useAdmin>;

describe("AdminLayout route guard", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders a loading state while useAdmin is loading", () => {
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoading: true } as ReturnType<typeof useAdmin>);

    render(
      <AdminLayout>
        <div>admin content</div>
      </AdminLayout>,
    );

    expect(screen.getByTestId("loading-state")).toBeInTheDocument();
    expect(screen.getByTestId("loading-state").parentElement).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText("admin content")).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("redirects to /access-denied when the caller is not an admin", async () => {
    mockUseAdmin.mockReturnValue({ isAdmin: false, isLoading: false } as ReturnType<typeof useAdmin>);

    render(
      <AdminLayout>
        <div>admin content</div>
      </AdminLayout>,
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/access-denied");
    });
    expect(screen.queryByText("admin content")).not.toBeInTheDocument();
  });

  it("renders children without redirecting for an authenticated admin", () => {
    mockUseAdmin.mockReturnValue({ isAdmin: true, isLoading: false } as ReturnType<typeof useAdmin>);

    render(
      <AdminLayout>
        <div>admin content</div>
      </AdminLayout>,
    );

    expect(screen.getByText("admin content")).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("wires ErrorBoundary recovery to the valid /admin/streams route", () => {
    mockUseAdmin.mockReturnValue({ isAdmin: true, isLoading: false } as ReturnType<typeof useAdmin>);

    render(
      <AdminLayout>
        <div>admin content</div>
      </AdminLayout>,
    );

    const boundary = screen.getByTestId("error-boundary");
    expect(boundary).toHaveAttribute("data-back-href", "/admin/streams");
    expect(boundary).toHaveAttribute("data-back-label", "Back to admin streams");
  });
});
