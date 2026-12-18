import { getActiveLocale, intlLocale, type Locale } from "./config";
import { en } from "./messages/en";
import { ha } from "./messages/ha";
import { yo } from "./messages/yo";
import { ig } from "./messages/ig";
import { pseudoLocalize } from "./pseudo";

export type MessageKey = keyof typeof en;

export type TranslateParams = Record<string, string | number>;

export interface TranslateOptions {
  locale?: Locale | string;
  params?: TranslateParams;
}

const catalogs: Record<string, Record<string, string>> = {
  "en-NG": en,
  "en-US": en,
  en,
  "ha-NG": ha,
  "yo-NG": yo,
  "ig-NG": ig,
};

const pluralRulesCache = new Map<string, Intl.PluralRules>();

function getPluralRules(locale: string): Intl.PluralRules {
  const key = intlLocale(locale);
  let rules = pluralRulesCache.get(key);
  if (!rules) {
    rules = new Intl.PluralRules(key);
    pluralRulesCache.set(key, rules);
  }
  return rules;
}

function resolveIcuPlurals(
  template: string,
  params: TranslateParams,
  locale: string,
): string {
  return template.replace(
    /\{(\w+),\s*plural,\s*([^{}]+)\}/g,
    (match, name: string, body: string) => {
      const raw = params[name];
      if (raw === undefined) return match;
      const count = Number(raw);
      if (Number.isNaN(count)) return match;

      const branches: Record<string, string> = {};
      const branchRe = /(=\d+|zero|one|two|few|many|other)\s*\{([^{}]*)\}/g;
      let m: RegExpExecArray | null;
      while ((m = branchRe.exec(body)) !== null) {
        branches[m[1]] = m[2];
      }

      const exact = branches[`=${count}`];
      if (exact !== undefined) return exact;

      let category = "other";
      try {
        category = getPluralRules(locale).select(count);
      } catch {
        category = "other";
      }
      return branches[category] ?? branches.other ?? match;
    },
  );
}

function interpolate(
  template: string,
  params: TranslateParams,
  locale: string,
): string {
  const withPlurals = resolveIcuPlurals(template, params, locale);
  return withPlurals.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

function isTranslateOptions(value: unknown): value is TranslateOptions {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const keys = Object.keys(value);
  if (keys.length === 0) return false;
  if (!keys.every((k) => k === "locale" || k === "params")) return false;
  const params = (value as TranslateOptions).params;
  if (params !== undefined && (typeof params !== "object" || params === null)) {
    return false;
  }
  return true;
}

export function t(
  key: MessageKey | string,
  paramsOrOptions?: TranslateParams | TranslateOptions,
): string {
  let locale: string = getActiveLocale();
  let params: TranslateParams = {};

  if (paramsOrOptions) {
    if (isTranslateOptions(paramsOrOptions)) {
      if (paramsOrOptions.locale) locale = paramsOrOptions.locale;
      if (paramsOrOptions.params) params = paramsOrOptions.params;
    } else {
      params = paramsOrOptions as TranslateParams;
    }
  }

  const catalog = catalogs[locale] ?? en;
  const template = catalog[key] ?? en[key] ?? key;

  if (locale === "pseudo") {
    return pseudoLocalize(interpolate(template, params, locale));
  }

  return interpolate(template, params, locale);
}
