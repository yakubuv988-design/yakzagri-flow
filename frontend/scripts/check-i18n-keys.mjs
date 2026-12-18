#!/usr/bin/env node
/**
 * i18n catalog key checker (issue #593).
 *
 * Zero-dependency static check that:
 *  - extracts t("...") / translateCopy("...") keys from frontend/src/
 *  - verifies every referenced key exists in en.ts
 *  - reports per-locale coverage for ha-NG, yo-NG, ig-NG
 *  - fails if a locale catalog has keys absent from en.ts
 *  - fails if {placeholder} interpolation variables mismatch between en.ts and translations
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FRONTEND_ROOT = join(__dirname, "..");
const SRC_DIR = join(FRONTEND_ROOT, "src");
const MESSAGES_DIR = join(SRC_DIR, "lib", "i18n", "messages");

const LOCALES = [
  { code: "en", file: "en.ts" },
  { code: "ha-NG", file: "ha.ts" },
  { code: "yo-NG", file: "yo.ts" },
  { code: "ig-NG", file: "ig.ts" },
];

const HASH_SUFFIX_RE = /^ui\.[a-z0-9_]+_[0-9a-f]{6,}$/i;

/** Flatten a nested object into dot-separated keys. */
function flatten(obj, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flatten(v, key, out);
    } else {
      out[key] = v;
    }
  }
  return out;
}

/**
 * Parse a TS message catalog file into a flat key->string map.
 * Handles `export const X = { ... }` and `export default { ... }` shapes
 * by evaluating the object literal with a minimal, safe transform.
 */
function loadCatalog(file) {
  const raw = readFileSync(join(MESSAGES_DIR, file), "utf8");
  // Strip TS type annotations / imports / exports to obtain a JS object literal.
  let body = raw
    .replace(/^\s*import[^;]+;\s*$/gm, "")
    .replace(/export\s+default\s+/, "module.exports = ")
    .replace(/export\s+const\s+\w+\s*(?::[^=]+)?=\s*/, "module.exports = ")
    .replace(/\bas\s+const\b/g, "")
    .replace(/\bsatisfies\s+[\w<>\[\]|&,\s]+/g, "");

  // Remove trailing type-only declarations that may remain.
  body = body.replace(/^\s*(?:type|interface)\s+[\s\S]*?;?\s*$/gm, "");

  const module = { exports: {} };
  // eslint-disable-next-line no-new-func
  const fn = new Function("module", "exports", body);
  fn(module, module.exports);
  const exported = module.exports;
  const root = exported && exported.default ? exported.default : exported;
  return flatten(root || {});
}

/** Recursively collect .ts/.tsx/.js/.jsx files under a directory. */
function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      walk(full, files);
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry)) {
      files.push(full);
    }
  }
  return files;
}

/** Extract literal keys passed to t("...") or translateCopy("..."). */
function extractKeys() {
  const keys = new Map(); // key -> Set<file>
  const callRe = /\b(?:t|translateCopy)\(\s*["'`]([^"'`]+)["'`]/g;
  for (const file of walk(SRC_DIR)) {
    if (file.startsWith(MESSAGES_DIR)) continue;
    const content = readFileSync(file, "utf8");
    let m;
    while ((m = callRe.exec(content)) !== null) {
      const key = m[1];
      if (!keys.has(key)) keys.set(key, new Set());
      keys.get(key).add(relative(FRONTEND_ROOT, file));
    }
  }
  return keys;
}

/** Extract {placeholder} variable names from a translation string. */
function placeholders(value) {
  if (typeof value !== "string") return new Set();
  const set = new Set();
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let m;
  while ((m = re.exec(value)) !== null) set.add(m[1]);
  return set;
}

function sameSet(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

function main() {
  const catalogs = {};
  for (const { code, file } of LOCALES) {
    catalogs[code] = loadCatalog(file);
  }

  const enKeys = catalogs["en"];
  const enKeySet = new Set(Object.keys(enKeys));
  const referenced = extractKeys();

  const errors = [];

  // 1. Referenced keys missing from en.ts
  const missingInEn = [];
  for (const [key, files] of referenced) {
    if (!enKeySet.has(key)) {
      missingInEn.push({ key, files: [...files] });
    }
  }
  if (missingInEn.length) {
    errors.push(
      `Missing keys in en.ts (${missingInEn.length}):\n` +
        missingInEn
          .map(({ key, files }) => `  - ${key}  (used in ${files.join(", ")})`)
          .join("\n")
    );
  }

  // 2. Hash-suffixed ui.* keys in en.ts
  const hashKeys = [...enKeySet].filter((k) => HASH_SUFFIX_RE.test(k));
  if (hashKeys.length) {
    errors.push(
      `Hash-suffixed ui.* keys found in en.ts (${hashKeys.length}):\n` +
        hashKeys.map((k) => `  - ${k}`).join("\n")
    );
  }

  // 3. Per-locale parity + placeholder checks
  const coverageLines = [];
  for (const { code } of LOCALES) {
    if (code === "en") continue;
    const locale = catalogs[code];
    const localeKeys = new Set(Object.keys(locale));

    const extra = [...localeKeys].filter((k) => !enKeySet.has(k));
    if (extra.length) {
      errors.push(
        `Keys in ${code} absent from en.ts (${extra.length}):\n` +
          extra.map((k) => `  - ${k}`).join("\n")
      );
    }

    const placeholderMismatches = [];
    for (const key of localeKeys) {
      if (!enKeySet.has(key)) continue;
      const enPh = placeholders(enKeys[key]);
      const locPh = placeholders(locale[key]);
      if (!sameSet(enPh, locPh)) {
        placeholderMismatches.push(
          `  - ${key}: en={${[...enPh].join(",")}} ${code}={${[...locPh].join(",")}}`
        );
      }
    }
    if (placeholderMismatches.length) {
      errors.push(
        `Placeholder mismatches in ${code} (${placeholderMismatches.length}):\n` +
          placeholderMismatches.join("\n")
      );
    }

    const covered = [...enKeySet].filter((k) => localeKeys.has(k)).length;
    const pct = enKeySet.size ? ((covered / enKeySet.size) * 100).toFixed(1) : "0.0";
    coverageLines.push(`  ${code}: ${covered}/${enKeySet.size} (${pct}%)`);
  }

  console.log("i18n key check");
  console.log(`  en.ts keys: ${enKeySet.size}`);
  console.log(`  referenced keys: ${referenced.size}`);
  console.log("Locale coverage:");
  for (const line of coverageLines) console.log(line);

  if (errors.length) {
    console.error("\ni18n check failed:\n");
    for (const err of errors) console.error(err + "\n");
    process.exit(1);
  }

  console.log("\ni18n check passed.");
}

main();
