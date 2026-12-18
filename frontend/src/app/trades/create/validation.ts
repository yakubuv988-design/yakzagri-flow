import { z } from "zod";
import { StrKey } from "@stellar/stellar-sdk";
import { t } from "@/lib/i18n";
import { COMMODITY_UNITS } from "@/lib/domain-schemas/trade";

export function isValidStellarAddress(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (StrKey.isValidEd25519PublicKey(trimmed)) {
    return true;
  }
  if (typeof StrKey.isValidContract === "function" && StrKey.isValidContract(trimmed)) {
    return true;
  }
  return false;
}

export function isSelfEscrowAddress(buyerAddress?: string | null, sellerAddress?: string | null): boolean {
  if (!buyerAddress || !sellerAddress) return false;
  const buyer = buyerAddress.trim().toUpperCase();
  const seller = sellerAddress.trim().toUpperCase();
  return buyer !== "" && buyer === seller;
}

export const MIN_DELIVERY_DEADLINE_MS = 60 * 60 * 1000; // 1 hour
export const MAX_DELIVERY_DEADLINE_MS = 180 * 24 * 60 * 60 * 1000; // 180 days

/**
 * Formats a duration in milliseconds as a human readable relative string,
 * e.g. "In 5 days", "In 3 hours", "In 45 minutes".
 */
export function formatRelativeDuration(ms: number): string {
  const abs = Math.abs(ms);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  let value: number;
  let unit: string;
  if (abs >= day) {
    value = Math.round(abs / day);
    unit = "day";
  } else if (abs >= hour) {
    value = Math.round(abs / hour);
    unit = "hour";
  } else {
    value = Math.max(1, Math.round(abs / minute));
    unit = "minute";
  }
  const plural = value === 1 ? unit : `${unit}s`;
  return ms >= 0 ? `In ${value} ${plural}` : `${value} ${plural} ago`;
}

/**
 * Validates an expected delivery deadline timestamp.
 * Returns an error message string, or null when valid.
 */
export function validateDeliveryDeadline(
  value: string | number | Date | null | undefined,
  now: number = Date.now()
): string | null {
  if (value === null || value === undefined || value === "") {
    return t("validation.deliveryDeadlineRequired");
  }
  const timestamp =
    value instanceof Date ? value.getTime() : typeof value === "number" ? value : Date.parse(value);
  if (isNaN(timestamp)) {
    return t("validation.deliveryDeadlineInvalid");
  }
  const diff = timestamp - now;
  if (diff < MIN_DELIVERY_DEADLINE_MS) {
    return t("validation.deliveryDeadlineMin");
  }
  if (diff > MAX_DELIVERY_DEADLINE_MS) {
    return t("validation.deliveryDeadlineMax");
  }
  return null;
}

export function createStep1Schema() {
  return z
  .object({
    commodity: z.string().min(1, { error: () => t("validation.selectCommodity") }),
    quantity: z.string().refine(
      (val) => {
        const n = parseFloat(val);
        return !isNaN(n) && n > 0;
      },
      { error: () => t("validation.quantityGreaterThanZero") }
    ),
    unit: z.enum(COMMODITY_UNITS, { error: () => t("validation.selectValidUnit") }),
    pricePerUnit: z.string().refine(
      (val) => {
        const n = parseFloat(val);
        return !isNaN(n) && n > 0;
      },
      { error: () => t("validation.priceGreaterThanZero") }
    ),
    currency: z.string().min(1),
    buyerAddress: z.string().optional(),
    sellerAddress: z.string().refine(
      (val) => isValidStellarAddress(val),
      { error: () => t("validation.invalidStellarAddress") }
    ),
    deliveryDeadline: z
      .union([z.string(), z.number(), z.date()])
      .optional()
      .refine((val) => val === undefined || validateDeliveryDeadline(val) === null, {
        error: () => t("validation.deliveryDeadlineRange"),
      }),
  })
  .superRefine((data, ctx) => {
    if (isSelfEscrowAddress(data.buyerAddress, data.sellerAddress)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: t("validation.selfEscrowAddress"),
        path: ["sellerAddress"],
      });
    }
    if (data.deliveryDeadline !== undefined) {
      const deadlineError = validateDeliveryDeadline(data.deliveryDeadline);
      if (deadlineError) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: deadlineError,
          path: ["deliveryDeadline"],
        });
      }
    }
  });
}

export const step1Schema = createStep1Schema();

export function createStep2Schema() {
  return z.object({
    buyerRatio: z.number().min(0).max(100),
    sellerRatio: z.number().min(0).max(100),
    deliveryDays: z.string().refine(
      (val) => {
        const n = parseInt(val);
        return !isNaN(n) && n >= 1 && n <= 90;
      },
      { error: () => t("validation.deliveryWindowRange") }
    ),
  });
}

export const step2Schema = createStep2Schema();

export const step3Schema = z
  .object({
    commodity: z.string().min(1),
    quantity: z.string().min(1),
    unit: z.enum(COMMODITY_UNITS, { error: () => t("validation.selectValidUnit") }),
    pricePerUnit: z.string().min(1),
    currency: z.string().min(1),
    buyerAddress: z.string().optional(),
    sellerAddress: z.string().refine((val) => isValidStellarAddress(val), {
      error: () => t("validation.invalidStellarAddress"),
    }),
    buyerRatio: z.number(),
    sellerRatio: z.number(),
    deliveryDays: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (isSelfEscrowAddress(data.buyerAddress, data.sellerAddress)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: t("validation.selfEscrowAddress"),
        path: ["sellerAddress"],
      });
    }
  });

export type Step1Data = z.infer<typeof step1Schema>;
export type Step2Data = z.infer<typeof step2Schema>;
export type Step3Data = z.infer<typeof step3Schema>;

export function validateStep1(
  data: Record<string, unknown>,
  buyerAddress?: string | null
): Record<string, string> {
  const payload =
    buyerAddress && !data.buyerAddress ? { ...data, buyerAddress } : data;
  const result = createStep1Schema().safeParse(payload);
  const errors: Record<string, string> = {};
  if (!result.success) {
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (!errors[path]) errors[path] = issue.message;
    }
  }
  if (data.deliveryDeadline !== undefined && !errors.deliveryDeadline) {
    const deadlineError = validateDeliveryDeadline(
      data.deliveryDeadline as string | number | Date | null | undefined
    );
    if (deadlineError) errors.deliveryDeadline = deadlineError;
  }
  return errors;
}

export function validateStep2(data: { buyerRatio: number; sellerRatio: number; deliveryDays: string }): Record<string, string> {
  const errors: Record<string, string> = {};
  if (data.buyerRatio + data.sellerRatio !== 100) {
    errors.sum = t("validation.lossRatiosSum");
  }
  const result = createStep2Schema().safeParse(data);
  if (!result.success) {
    for (const issue of result.error.issues) {
      const path = issue.path.join(".");
      if (!errors[path]) errors[path] = issue.message;
    }
  }
  return errors;
}

// FRSC vehicle plate: 3 letters, 3 digits, 2 letters (e.g. ABC-123XY)
export const FRSC_PLATE_REGEX = /^[A-Z]{3}-\d{3}[A-Z]{2}$/;
export const FRSC_PLATE_ERROR = "Enter a valid plate number, e.g. ABC-123XY or AAA-123AA";

/** Input mask: uppercases, strips invalid chars, inserts the dash after 3 letters. */
export function formatPlateNumber(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const letters = clean.slice(0, 3).replace(/[^A-Z]/g, "");
  if (letters.length < 3) return letters;
  const rest = clean.slice(3);
  const digits = rest.match(/^\d{0,3}/)![0];
  const tail = digits.length === 3 ? rest.slice(3).replace(/[^A-Z]/g, "").slice(0, 2) : "";
  return `${letters}-${digits}${tail}`;
}

export function isValidPlateNumber(val: string): boolean {
  return FRSC_PLATE_REGEX.test(val.trim().toUpperCase());
}

export function validatePlateNumber(val: string): string | null {
  return isValidPlateNumber(val) ? null : FRSC_PLATE_ERROR;
}
