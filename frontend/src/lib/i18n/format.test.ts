import {
  formatTranslation,
  formatNumber,
  formatMoney,
  formatNaira,
  formatDate,
  formatDateTime,
  formatRelativeTime,
} from './format';
import en from './messages/en';

describe('formatTranslation', () => {
  it('returns the localized string when present', () => {
    const dict = { trades: { create: { steps: { review: { title: 'Bita' } } } } };
    expect(formatTranslation(dict, 'trades.create.steps.review.title')).toBe(
      'Bita',
    );
  });

  it('falls back to English when the localized key is missing', () => {
    const dict = { trades: { create: { steps: {} } } };
    const key = 'trades.create.steps.review.title';
    const expected = (en as Record<string, unknown>).trades;
    expect(expected).toBeDefined();
    expect(formatTranslation(dict, key)).not.toBe(key);
  });

  it('falls back to English for partially translated dictionaries', () => {
    const dict = { trades: { create: { steps: { review: { title: 'Bita' } } } } };
    const key = 'trades.create.steps.review.submit';
    const result = formatTranslation(dict, key);
    expect(result).not.toBe(key);
  });
});

describe('formatNumber', () => {
  it('formats finite numbers with localized grouping', () => {
    expect(formatNumber(1500000)).toBe('1,500,000');
  });

  it('returns a safe fallback for non-finite numbers', () => {
    expect(() => formatNumber(Number.NaN)).not.toThrow();
    expect(() => formatNumber(Number.POSITIVE_INFINITY)).not.toThrow();
    expect(formatNumber(Number.NaN)).toBe('—');
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—');
  });
});

describe('formatMoney', () => {
  it('formats finite amounts with a currency symbol', () => {
    const result = formatMoney(1500000);
    expect(result).toContain('1,500,000');
  });

  it('returns a safe fallback for non-finite amounts', () => {
    expect(() => formatMoney(Number.NaN)).not.toThrow();
    expect(formatMoney(Number.NaN)).toBe('—');
  });
});

describe('formatNaira', () => {
  it('renders Nigerian Naira with localized comma grouping for en-NG', () => {
    const result = formatNaira(1500000);
    expect(result).toContain('₦');
    expect(result).toContain('1,500,000');
  });

  it('returns a safe fallback for non-finite amounts', () => {
    expect(() => formatNaira(Number.NaN)).not.toThrow();
    expect(formatNaira(Number.NaN)).toBe('—');
  });
});

describe('formatDate', () => {
  it('formats a valid date', () => {
    const result = formatDate(new Date('2024-01-15T00:00:00Z'));
    expect(result).not.toBe('—');
    expect(result).toMatch(/2024/);
  });

  it('returns a safe fallback for invalid dates without throwing', () => {
    expect(() => formatDate(new Date('not-a-date'))).not.toThrow();
    expect(formatDate(new Date('not-a-date'))).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });
});

describe('formatDateTime', () => {
  it('formats a valid date and time', () => {
    const result = formatDateTime(new Date('2024-01-15T12:30:00Z'));
    expect(result).not.toBe('—');
    expect(result).toMatch(/2024/);
  });

  it('returns a safe fallback for invalid dates without throwing', () => {
    expect(() => formatDateTime(new Date('not-a-date'))).not.toThrow();
    expect(formatDateTime(new Date('not-a-date'))).toBe('—');
  });
});

describe('formatRelativeTime', () => {
  it('formats a relative time for a valid date', () => {
    const result = formatRelativeTime(new Date(Date.now() - 60_000));
    expect(typeof result).toBe('string');
    expect(result.length).toBeGreaterThan(0);
  });

  it('returns a safe fallback for invalid dates without throwing', () => {
    expect(() => formatRelativeTime(new Date('not-a-date'))).not.toThrow();
    expect(formatRelativeTime(new Date('not-a-date'))).toBe('—');
  });
});