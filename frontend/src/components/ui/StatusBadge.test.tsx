import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  StatusBadge,
  getStatusDotClasses,
  type StatusVariant,
} from './StatusBadge';

const cases: Array<{ variant: StatusVariant; bg: string; text: string }> = [
  { variant: 'success', bg: 'bg-status-success/15', text: 'text-status-success' },
  { variant: 'warning', bg: 'bg-status-warning/15', text: 'text-status-warning' },
  { variant: 'danger', bg: 'bg-status-danger/15', text: 'text-status-danger' },
  { variant: 'info', bg: 'bg-status-info/15', text: 'text-status-info' },
  { variant: 'locked', bg: 'bg-status-locked/15', text: 'text-status-locked' },
  { variant: 'draft', bg: 'bg-status-draft/15', text: 'text-status-draft' },
];

describe('StatusBadge', () => {
  it.each(cases)('applies token classes for $variant', ({ variant, bg, text }) => {
    render(<StatusBadge variant={variant} label={variant} />);
    const badge = screen.getByText(variant);
    expect(badge).toHaveClass(bg);
    expect(badge).toHaveClass(text);
    expect(badge).toHaveAttribute('data-variant', variant);
  });

  it('does not render hardcoded hex colors', () => {
    const { container } = render(<StatusBadge variant="success" label="Delivered" />);
    expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it('hides the dot when showDot is false', () => {
    const { container } = render(
      <StatusBadge variant="success" label="Delivered" showDot={false} />,
    );
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
  });

  it('renders a dot by default', () => {
    const { container } = render(<StatusBadge variant="success" label="Delivered" />);
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
  });
});

describe('StatusBadge escrow statuses', () => {
  const escrowStatuses: Array<{ status: string; variant: StatusVariant }> = [
    { status: 'pending', variant: 'warning' },
    { status: 'funded', variant: 'info' },
    { status: 'active', variant: 'info' },
    { status: 'in_transit', variant: 'info' },
    { status: 'delivered', variant: 'success' },
    { status: 'released', variant: 'success' },
    { status: 'completed', variant: 'success' },
    { status: 'disputed', variant: 'danger' },
    { status: 'resolved', variant: 'success' },
    { status: 'cancelled', variant: 'danger' },
    { status: 'expired', variant: 'danger' },
    { status: 'refunded', variant: 'warning' },
  ];

  it.each(escrowStatuses)(
    'maps escrow status "$status" to variant "$variant"',
    ({ status, variant }) => {
      render(<StatusBadge status={status} />);
      const badge = screen.getByText(/./);
      expect(badge).toHaveAttribute('data-variant', variant);
    },
  );

  it('falls back to the draft variant for unknown statuses', () => {
    render(<StatusBadge status="totally-unknown-status" />);
    const badge = screen.getByText(/./);
    expect(badge).toHaveAttribute('data-variant', 'draft');
  });

  it('falls back to the draft variant when status is null or undefined', () => {
    const { container: nullContainer } = render(<StatusBadge status={null} />);
    expect(nullContainer.firstChild).toHaveAttribute('data-variant', 'draft');

    const { container: undefinedContainer } = render(<StatusBadge status={undefined} />);
    expect(undefinedContainer.firstChild).toHaveAttribute('data-variant', 'draft');
  });
});

describe('getStatusDotClasses', () => {
  const knownStatuses = [
    'pending',
    'funded',
    'active',
    'in_transit',
    'delivered',
    'released',
    'completed',
    'disputed',
    'resolved',
    'cancelled',
    'expired',
    'refunded',
  ];

  it.each(knownStatuses)('returns a defined class for "%s"', (status) => {
    const classes = getStatusDotClasses(status);
    expect(typeof classes).toBe('string');
    expect(classes.trim().length).toBeGreaterThan(0);
    expect(classes).toMatch(/bg-status-/);
  });

  it('returns a defined fallback class for unknown statuses', () => {
    const classes = getStatusDotClasses('not-a-real-status');
    expect(typeof classes).toBe('string');
    expect(classes.trim().length).toBeGreaterThan(0);
    expect(classes).toMatch(/bg-status-/);
  });

  it('returns a defined fallback class for null and undefined', () => {
    expect(getStatusDotClasses(null)).toMatch(/bg-status-/);
    expect(getStatusDotClasses(undefined)).toMatch(/bg-status-/);
  });

  it('is case-insensitive and tolerates surrounding whitespace', () => {
    expect(getStatusDotClasses('  CANCELLED  ')).toBe(getStatusDotClasses('cancelled'));
  });
});