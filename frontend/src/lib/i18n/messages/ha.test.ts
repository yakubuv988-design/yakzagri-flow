import { describe, expect, it } from "vitest";
import en from "./en";
import ha from "./ha";

const NAMESPACES = ["common", "wallet", "trade", "validation"] as const;

describe("Hausa (ha) catalog", () => {
  it.each(NAMESPACES)("covers every %s key defined in en.ts", (namespace) => {
    const enKeys = Object.keys((en as Record<string, Record<string, string>>)[namespace] ?? {});
    const haKeys = new Set(Object.keys((ha as Record<string, Record<string, string>>)[namespace] ?? {}));

    const missing = enKeys.filter((key) => !haKeys.has(key));
    expect(missing).toEqual([]);
  });

  it("does not reference the internal repo slug in wallet prompts", () => {
    const wallet = (ha as Record<string, Record<string, string>>).wallet ?? {};
    const offending = Object.entries(wallet).filter(([, value]) =>
      typeof value === "string" && value.includes("yakzagri-flow"),
    );
    expect(offending).toEqual([]);
  });
});
