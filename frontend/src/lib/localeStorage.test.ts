import { describe, expect, it } from "vitest";
import { normalizeAppLocale } from "./localeStorage";

describe("localeStorage", () => {
  it("normalizes supported locales and falls back to en", () => {
    expect(normalizeAppLocale("ig")).toBe("ig");
    expect(normalizeAppLocale("FR")).toBe("en");
  });
});
