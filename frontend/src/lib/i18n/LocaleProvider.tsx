'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_LOCALE,
  Locale,
  localeDirection,
  persistLocale,
  resolveLocale,
  setActiveLocale,
} from '@/lib/i18n/config';

interface LocaleContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  isRTL: boolean;
}

const LocaleContext = createContext<LocaleContextValue | undefined>(undefined);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  const applyDocumentLocale = useCallback((next: Locale) => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
      document.documentElement.dir = localeDirection(next);
    }
  }, []);

  useEffect(() => {
    const stored = resolveLocale();
    setActiveLocale(stored);
    setLocaleState(stored);
    applyDocumentLocale(stored);
  }, [applyDocumentLocale]);

  const setLocale = useCallback(
    (next: Locale) => {
      setActiveLocale(next);
      persistLocale(next);
      setLocaleState(next);
      applyDocumentLocale(next);
    },
    [applyDocumentLocale],
  );

  const rtl = localeDirection(locale) === 'rtl';

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, setLocale, isRTL: rtl }),
    [locale, setLocale, rtl],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within a LocaleProvider');
  }
  return ctx;
}
