import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { setActiveLocale } from "@/lib/i18n";
import { validateStep1, validateStep2 } from "./validation";

describe("trade create validation i18n", () => {
  beforeEach(() => {
    setActiveLocale("en-NG");
  });

  afterEach(() => {
    setActiveLocale("en-NG");
  });

  it("returns English validation errors under en-NG", () => {
    const result = validateStep1({
      commodity: "",
      quantity: 0,
      buyerAddress: "GABC",
      sellerAddress: "GABC",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages).toContain("Select a commodity");
      expect(messages).toContain("Quantity must be greater than 0");
      expect(messages).toContain(
        "Buyer and seller Stellar addresses cannot be identical"
      );
    }
  });

  it("returns Hausa validation errors after switching locale mid-session", () => {
    setActiveLocale("ha-NG");

    const result = validateStep1({
      commodity: "",
      quantity: 0,
      buyerAddress: "GABC",
      sellerAddress: "GABC",
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages).not.toContain("Select a commodity");
      expect(messages).not.toContain("Quantity must be greater than 0");
      expect(messages).not.toContain(
        "Buyer and seller Stellar addresses cannot be identical"
      );
      expect(messages.some((message) => /[\u0100-\u024F]/.test(message))).toBe(
        true
      );
    }
  });

  it("localizes step 2 validation errors after switching locale", () => {
    setActiveLocale("ha-NG");

    const result = validateStep2({
      deliveryDeadline: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message);
      expect(messages.length).toBeGreaterThan(0);
      expect(messages.some((message) => /[\u0100-\u024F]/.test(message))).toBe(
        true
      );
    }
  });
});
