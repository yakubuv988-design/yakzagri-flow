import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { CopyButton } from '../CopyButton';

describe('CopyButton', () => {
  const originalClipboard = navigator.clipboard;
  const originalExecCommand = document.execCommand;

  afterEach(() => {
    jest.useRealTimers();
    Object.defineProperty(navigator, 'clipboard', {
      value: originalClipboard,
      configurable: true,
    });
    document.execCommand = originalExecCommand;
    jest.restoreAllMocks();
  });

  it('copies text and announces success via aria-live status', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<CopyButton text="GABC123" />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('GABC123'));

    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    await waitFor(() =>
      expect(status).toHaveTextContent(/copied to clipboard/i),
    );
  });

  it('resets the aria-live announcement after 2 seconds', async () => {
    jest.useFakeTimers();
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(<CopyButton text="GABC123" />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/copied to clipboard/i),
    );

    act(() => {
      jest.advanceTimersByTime(2000);
    });

    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('falls back to execCommand when clipboard API rejects', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    const execCommand = jest.fn().mockReturnValue(true);
    document.execCommand = execCommand;

    render(<CopyButton text="GABC123" />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(execCommand).toHaveBeenCalledWith('copy'));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(/copied to clipboard/i),
    );
  });

  it('handles clipboard failure gracefully without unhandled rejections', async () => {
    const writeText = jest.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    document.execCommand = jest.fn().mockReturnValue(false);

    render(<CopyButton text="GABC123" />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => expect(writeText).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('status')).not.toHaveTextContent(/copied to clipboard/i),
    );
  });
});
