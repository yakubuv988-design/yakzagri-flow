import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ReputationPage from '../page';

const mockFetchReputation = jest.fn();
const mockPush = jest.fn();
const mockUseAuth = jest.fn();

jest.mock('@/lib/api', () => ({
  fetchReputation: (...args: unknown[]) => mockFetchReputation(...args),
}));

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

const VALID_ADDRESS = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';
const SECRET_KEY = 'SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

describe('ReputationPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseAuth.mockReturnValue({ isAuthenticated: true, address: VALID_ADDRESS });
  });

  it('renders loading skeletons while fetching', () => {
    mockFetchReputation.mockReturnValue(new Promise(() => {}));

    render(<ReputationPage />);

    expect(screen.getByTestId('reputation-loading')).toBeInTheDocument();
  });

  it('renders the reputation score once loaded', async () => {
    mockFetchReputation.mockResolvedValue({ score: 87, level: 'Trusted' });

    render(<ReputationPage />);

    expect(await screen.findByText('87')).toBeInTheDocument();
    expect(screen.getByText('Trusted')).toBeInTheDocument();
    expect(screen.queryByTestId('reputation-loading')).not.toBeInTheDocument();
  });

  it('shows an error state and retries on button click', async () => {
    mockFetchReputation
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ score: 42, level: 'Newcomer' });

    render(<ReputationPage />);

    expect(await screen.findByText(/network error/i)).toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: /retry/i });
    await userEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText('42')).toBeInTheDocument();
    });
    expect(mockFetchReputation).toHaveBeenCalledTimes(2);
  });

  it('allows unauthenticated visitors to search a valid public address', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, address: null });

    render(<ReputationPage />);

    expect(screen.getByText(/connect wallet to view your own reputation/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/look up a farmer/i);
    await userEvent.type(input, VALID_ADDRESS);
    await userEvent.click(screen.getByRole('button', { name: /search/i }));

    expect(mockPush).toHaveBeenCalledWith(`/reputation/${VALID_ADDRESS}`);
  });

  it('blocks navigation and shows an error for an invalid address', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, address: null });

    render(<ReputationPage />);

    const input = screen.getByLabelText(/look up a farmer/i);
    await userEvent.type(input, 'not-a-valid-address');
    await userEvent.click(screen.getByRole('button', { name: /search/i }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/valid stellar public address/i);
  });

  it('blocks navigation and warns when a secret key is submitted', async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, address: null });

    render(<ReputationPage />);

    const input = screen.getByLabelText(/look up a farmer/i);
    await userEvent.type(input, SECRET_KEY);
    await userEvent.click(screen.getByRole('button', { name: /search/i }));

    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent(/secret key/i);
  });
});
