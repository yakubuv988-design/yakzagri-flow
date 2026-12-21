import { z } from "zod";
import { StrKey } from "@stellar/stellar-sdk";
import { t } from "@/lib/i18n";
import { FRSC_PLATE_REGEX } from "@/app/trades/create/validation";

const SECRET_KEY_MESSAGE = "Never enter your private secret key";

/**
 * Strips HTML/script tags and dangerous content from a string.
 * SSR-safe: in Node (no `window`) it uses a regex-based sanitizer;
 * in the browser it lazily loads DOMPurify.
 */
const sanitizeHtml = (value: string): string => {
  if (typeof window !== "undefined") {
    // Lazy require so SSR/Node never evaluates dompurify at module load time.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const DOMPurify = require("dompurify");
    const purifier = DOMPurify.default ?? DOMPurify;
    return purifier.sanitize(value, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
  }
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/javascript:/gi, "");
};

/** Zod schema for a sanitized, length-bounded notes field. */
export const sanitizedNotes = (maxLength: number, message: string) =>
  z
    .string()
    .transform((value) => sanitizeHtml(value))
    .refine((value) => value.length <= maxLength, { message });

/** Nigerian FRSC license plate schema. */
export const PlateNumberSchema = z
  .string()
  .trim()
  .regex(FRSC_PLATE_REGEX, t("validation.invalidPlateNumber"));
=======

/**
 * Detects a Stellar secret key (56-char base32 string starting with `S`).
 * Novice users sometimes paste their secret key into address fields.
 */
export const isStellarSecretKey = (value: string): boolean => {
  const candidate = value.trim();
  if (!candidate.startsWith("S")) return false;
  if (candidate.length !== 56) return false;
  return /^S[A-Z2-7]{55}$/.test(candidate);
};

const isValidStellarAddress = (value: string): boolean => {
  const address = value.trim();
  if (!address) return false;
  if (address.startsWith("G")) return StrKey.isValidEd25519PublicKey(address);
  if (address.startsWith("C")) return StrKey.isValidContract(address);
  return false;
};

const stellarAddressField = (requiredMessage: string) =>
  z
    .string()
    .min(1, requiredMessage)
    .refine((value) => !isStellarSecretKey(value), { message: SECRET_KEY_MESSAGE })
    .refine((value) => isValidStellarAddress(value), { message: "Invalid Stellar address" });

export const TradeSchema = z.object({
  tradeId: z.string().min(1, "Trade ID is required"),
  buyerAddress: stellarAddressField("Buyer address is required"),
  sellerAddress: stellarAddressField("Seller address is required"),
  amountCngn: z
    .string()
    .regex(/^\d+(\.\d+)?$/, t("validation.amountPositiveNumber")),
  buyerLossBps: z
    .number()
    .int(t("validation.wholeNumber"))
    .min(0, t("validation.nonNegative"))
    .max(10000, t("validation.maxBps")),
  sellerLossBps: z
    .number()
    .int(t("validation.wholeNumber"))
    .min(0, t("validation.nonNegative"))
    .max(10000, t("validation.maxBps")),
  status: z.string().min(1, t("validation.statusRequired")),
  createdAt: z.string().min(1, t("validation.createdAtRequired")),
  updatedAt: z.string().min(1, t("validation.updatedAtRequired")),
}).superRefine((data, ctx) => {
  if (data.buyerLossBps + data.sellerLossBps !== 10000) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: t("validation.lossBpsMustSumTo10000"),
      path: ["sellerLossBps"],
    });
  }
  if (data.buyerAddress.trim() === data.sellerAddress.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: t("validation.buyerSellerAddressesMustDiffer"),
      path: ["sellerAddress"],
    });
  }
});

export type Trade = z.infer<typeof TradeSchema>;

export const WalletSchema = z.object({
  balance: z
    .string()
    .regex(/^\d+(\.\d+)?$/, t("validation.balanceNonNegative")),
  asset: z.string().min(1, t("validation.assetRequired")),
});

export type Wallet = z.infer<typeof WalletSchema>;

export const DisputeSchema = z.object({
  tradeId: z.string().min(1, t("validation.tradeIdRequired")),
  reason: z
    .string()
    .min(10, t("validation.reasonMinLength"))
    .max(500, t("validation.reasonMaxLength")),
  category: z.enum(["quality", "delivery", "payment", "fraud", "other"], {
    message: t("validation.invalidDisputeCategory"),
  }),
  evidenceCids: z.array(z.string().min(1)).optional(),
});

export type Dispute = z.infer<typeof DisputeSchema>;

export const ManifestSchema = z.object({
  driverName: z
    .string()
    .min(2, t("validation.driverNameMinLength"))
    .max(100, t("validation.driverNameMaxLength")),
  driverPhone: z
    .string()
    .regex(/^\+?[0-9\s\-().]{7,20}$/, t("validation.invalidPhoneFormat")),
  licensePlate: PlateNumberSchema,
  vehicleType: z.string().max(50, t("validation.vehicleTypeMaxLength")).optional(),
  notes: sanitizedNotes(500, t("validation.notesMaxLength")).optional(),
});

export type Manifest = z.infer<typeof ManifestSchema>;

export const NotificationPreferencesSchema = z.object({
  email: z.boolean(),
  sms: z.boolean(),
  push: z.boolean(),
  tradeUpdates: z.boolean(),
  disputeAlerts: z.boolean(),
  settlementAlerts: z.boolean(),
  marketingEmails: z.boolean().default(false),
});

export type NotificationPreferences = z.infer<typeof NotificationPreferencesSchema>;

/**
 * Per-endpoint response schemas used to validate live API responses.
 * Attach these to `request()`/`requestWithResult()` so backend schema drift
 * is caught at the boundary instead of silently breaking the UI.
 */
export const TradeListSchema = z.array(TradeSchema);
export type TradeList = z.infer<typeof TradeListSchema>;

export const TradeResponseSchema = TradeSchema;
export type TradeResponse = z.infer<typeof TradeResponseSchema>;

export const WalletResponseSchema = WalletSchema;
export type WalletResponse = z.infer<typeof WalletResponseSchema>;

export const DisputeResponseSchema = DisputeSchema;
export type DisputeResponse = z.infer<typeof DisputeResponseSchema>;

export const ManifestResponseSchema = ManifestSchema;
export type ManifestResponse = z.infer<typeof ManifestResponseSchema>;

export const NotificationPreferencesResponseSchema = NotificationPreferencesSchema;
export type NotificationPreferencesResponse = z.infer<
  typeof NotificationPreferencesResponseSchema
>;

export const ApiErrorSchema = z.object({
  message: z.string().min(1, t("validation.errorMessageRequired")),
  code: z.string().optional(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const EmptyResponseSchema = z.union([z.null(), z.undefined(), z.object({}).passthrough()]);
export type EmptyResponse = z.infer<typeof EmptyResponseSchema>;

/** Minimum lead time (seconds) between "now" and a stream's start time. */
export const MIN_STREAM_START_LEAD_SECONDS = 60;

/**
 * Stream start time (unix seconds) must be at least 60s in the future,
 * otherwise the Soroban contract call underflows.
 * `now` is injectable (unix seconds) for deterministic tests.
 */
export const createStreamStartTimeSchema = (
  now: () => number = () => Math.floor(Date.now() / 1000),
) =>
  z
    .number({ message: "Start time is required" })
    .int("Start time must be a whole number of seconds")
    .refine((startTime) => startTime >= now() + MIN_STREAM_START_LEAD_SECONDS, {
      message: "Start time must be at least 60 seconds in the future",
    });

export const StreamStartTimeSchema = createStreamStartTimeSchema();
