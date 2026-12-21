import en from './messages/en';
import { intlLocale, resolveLocale } from './config';

type Dictionary = Record<string, unknown>;

function lookup(dict: Dictionary, key: string): string | undefined {
  const parts = key.split('.');
  let current: unknown = dict;
  for (const part of parts) {
    if (current === null || typeof current !== 'object') {
      return undefined;
    }
    current = (current as Dictionary)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

/**
 * Resolve a dot-notation translation key against the given dictionary,
 * falling back to the English dictionary when the localized key is missing.
 */
export function formatTranslation(
  dict: Dictionary | undefined,
  key: string,
): string {
  const localized = dict ? lookup(dict, key) : undefined;
  if (localized !== undefined) {
    return localized;
  }

  const fallback = lookup(en as Dictionary, key);
  if (fallback !== undefined) {
    if (process.env.NODE_ENV === 'development') {
      // eslint-disable-next-line no-console
      console.warn(
        `[i18n] Missing translation for key "${key}"; falling back to English.`,
      );
    }
    return fallback;
  }

  return key;
}

function currentLocale(): string {
  try {
    return intlLocale(resolveLocale());
  } catch {
    return 'en-NG';
  }
}

/**
 * Format a number using the active locale.
 * Non-finite values degrade gracefully to an empty string.
 */
export function formatNumber(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '';
  }
  try {
    return new Intl.NumberFormat(currentLocale(), options).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Format a monetary amount using the active locale.
 */
export function formatMoney(
  value: number,
  currency = 'NGN',
  options?: Intl.NumberFormatOptions,
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '';
  }
  try {
    return new Intl.NumberFormat(currentLocale(), {
      style: 'currency',
      currency,
      ...options,
    }).format(value);
  } catch {
    return String(value);
  }
}

/**
 * Format an amount in Nigerian Naira (NGN) using the active locale.
 */
export function formatNaira(
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return formatMoney(value, 'NGN', options);
}

function toDate(value: Date | string | number): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date;
}

/**
 * Format a date using the active locale.
 * Invalid dates degrade gracefully to an empty string.
 */
export function formatDate(
  value: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = toDate(value);
  if (!date) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(currentLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      ...options,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/**
 * Format a date and time using the active locale.
 * Invalid dates degrade gracefully to an empty string.
 */
export function formatDateTime(
  value: Date | string | number,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = toDate(value);
  if (!date) {
    return '';
  }
  try {
    return new Intl.DateTimeFormat(currentLocale(), {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...options,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 1000 * 60 * 60 * 24 * 365],
  ['month', 1000 * 60 * 60 * 24 * 30],
  ['week', 1000 * 60 * 60 * 24 * 7],
  ['day', 1000 * 60 * 60 * 24],
  ['hour', 1000 * 60 * 60],
  ['minute', 1000 * 60],
  ['second', 1000],
];

/**
 * Format a date relative to now (e.g. "3 days ago") using the active locale.
 * Invalid dates degrade gracefully to an empty string.
 */
export function formatRelativeTime(
  value: Date | string | number,
  base: Date | string | number = Date.now(),
): string {
  const date = toDate(value);
  const reference = toDate(base);
  if (!date || !reference) {
    return '';
  }

  const diffMs = date.getTime() - reference.getTime();
  const absMs = Math.abs(diffMs);

  let unit: Intl.RelativeTimeFormatUnit = 'second';
  let divisor = 1000;
  for (const [candidateUnit, candidateMs] of RELATIVE_UNITS) {
    if (absMs >= candidateMs) {
      unit = candidateUnit;
      divisor = candidateMs;
      break;
    }
  }

  const amount = Math.round(diffMs / divisor);
  try {
    return new Intl.RelativeTimeFormat(currentLocale(), {
      numeric: 'auto',
    }).format(amount, unit);
  } catch {
    return date.toISOString();
  }
}