import React from 'react';
import { render, act } from '@testing-library/react';
import { LocaleProvider, useLocale } from '../LocaleProvider';
import { Locale } from '../index';
import { DEFAULT_LOCALE, localeDirection } from '../config';

function LocaleSwitcher() {
  const { setLocale } = useLocale();
  return (
    <div>
      <button onClick={() => setLocale('ar' as Locale)}>ar</button>
      <button onClick={() => setLocale('ha-Arab' as Locale)}>ha-Arab</button>
      <button onClick={() => setLocale('en' as Locale)}>en</button>
    </div>
  );
}

describe('LocaleProvider RTL direction', () => {
  beforeEach(() => {
    document.documentElement.dir = '';
    document.documentElement.lang = '';
    window.localStorage.clear();
  });

  it('initializes SSR-safely with DEFAULT_LOCALE and updates lang/dir on locale change', () => {
    const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const { getByText } = render(
      <LocaleProvider>
        <LocaleSwitcher />
      </LocaleProvider>,
    );

    expect(document.documentElement.lang).toBe(DEFAULT_LOCALE);
    expect(document.documentElement.dir).toBe(localeDirection(DEFAULT_LOCALE));

    act(() => {
      getByText('ar').click();
    });
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(window.localStorage.getItem('locale')).toBe('ar');

    act(() => {
      getByText('ha-Arab').click();
    });
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ha-Arab');
    expect(window.localStorage.getItem('locale')).toBe('ha-Arab');

    act(() => {
      getByText('en').click();
    });
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(window.localStorage.getItem('locale')).toBe('en');

    const hydrationWarnings = consoleErrorSpy.mock.calls.filter(([message]) =>
      typeof message === 'string' && /hydrat/i.test(message),
    );
    expect(hydrationWarnings).toHaveLength(0);

    consoleErrorSpy.mockRestore();
  });
});