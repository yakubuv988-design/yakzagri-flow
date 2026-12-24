export const YAKZAGRI_LOCALE_KEY = "yakzagri_locale";
export const SUPPORTED_LOCALES = ["en", "ig", "ha", "yo"] as const;
export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export function normalizeAppLocale(raw: string | null | undefined): AppLocale {
  const clean = (raw ?? "").trim().toLowerCase();
  return (SUPPORTED_LOCALES as readonly string[]).includes(clean) ? (clean as AppLocale) : "en";
}
