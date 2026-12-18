"use client";
import { t as translateCopy } from "@/lib/i18n";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTrade } from "../TradeContext";
import { isSelfEscrowAddress, isValidStellarAddress, formatDeliveryWindowSummary } from "../validation";
import { useAuth } from "@/hooks/useAuth";
import { submitTradeCreation } from "@/lib/trades/submitTradeCreation";
import { createTradeInputSchema, fieldErrors } from "@/lib/domain-schemas/trade";
import Link from "next/link";
import { LegalDisclaimerModal } from "@/components/ui/LegalDisclaimerModal";
import { useOffline } from "@/hooks/useOffline";
import { useOfflineQueueStore } from "@/stores/offlineQueueStore";
import { useToast } from "@/hooks/useToast";
import { shouldDedup, registerAction } from "@/lib/actionDedup";
import { getOrCreateIdempotencyKey, clearIdempotencyKey } from "@/lib/idempotency";
import { generateCorrelationId } from "@/lib/correlationId";
import { formatNumber } from "@/lib/i18n/format";
import { formatFeeXlm } from "@/lib/stellar/format";
import { XdrCountdownBadge } from "@/components/trades/XdrCountdownBadge";

export const SLIPPAGE_TOLERANCE_OPTIONS = [
  { label: "0.5%", value: 0.5, bps: 50 },
  { label: "1.0%", value: 1.0, bps: 100 },
  { label: "2.0%", value: 2.0, bps: 200 },
] as const;

export interface SorobanSimulationBreakdown {
  baseFeeXlm: string;
  resourceFeeXlm: string;
  totalEstimatedFeeXlm: string;
  cpuInstructions: string;
  ledgerReads: number;
  ledgerWrites: number;
  rentBumpStroops: number;
}

export function estimateSorobanSimulation(rawAmount: number): SorobanSimulationBreakdown {
  const validAmount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0;
  const baseFeeStroops = 100;
  const resourceFeeStroops = validAmount > 0 ? 45_200 : 32_000;
  const totalStroops = baseFeeStroops + resourceFeeStroops;
  return {
    baseFeeXlm: formatFeeXlm(baseFeeStroops / 1e7),
    resourceFeeXlm: formatFeeXlm(resourceFeeStroops / 1e7),
    totalEstimatedFeeXlm: formatFeeXlm(totalStroops / 1e7),
    cpuInstructions: validAmount > 0 ? "1,420,000" : "980,000",
    ledgerReads: 4,
    ledgerWrites: 2,
    rentBumpStroops: 12_400,
  };
}

type Row = { label: string; value: string };
type CompletedTrade = { tradeId: string; transactionHash: string };
type Step3ReviewProps = {
  onCreated?: (trade: CompletedTrade) => void;
  completedTrade?: CompletedTrade;
  onStartNewTrade?: () => void;
};

function ReviewRow({ label, value }: Row) {
  return (
    <div className="flex items-center justify-between py-3 border-b border-border-default last:border-0">
      <span className="text-sm text-text-secondary">{label}</span>
      <span className="text-sm text-text-primary font-medium text-right max-w-[60%] break-all">{value}</span>
    </div>
  );
}

export function Step3Review({ onCreated, completedTrade, onStartNewTrade }: Step3ReviewProps) {
  const router = useRouter();
  const { data, setStep } = useTrade();
  const { token, address, isAuthenticated, isWalletConnected, connectWallet, authenticate } = useAuth();
  const { isOffline } = useOffline();
  const enqueue = useOfflineQueueStore((s) => s.enqueue);
  const pendingCount = useOfflineQueueStore((s) => s.queue.length);
  const { addToastWithCorrelation, updateToast } = useToast();
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [tradeId, setTradeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [slippageTolerance, setSlippageTolerance] = useState<number>(0.5);
  // Prepared unsigned XDR + its ledger timebounds (maxTime, unix seconds).
  // Populated once the backend prepares the transaction; drives the expiry countdown.
  const [preparedXdr, setPreparedXdr] = useState<string | null>(null);
  const [xdrMaxTime, setXdrMaxTime] = useState<number | null>(null);
  const [xdrExpired, setXdrExpired] = useState(false);
  const [refreshingXdr, setRefreshingXdr] = useState(false);
  const [queuedOffline, setQueuedOffline] = useState(false);

  const qty = parseFloat(data.quantity);
  const price = parseFloat(data.pricePerUnit);
  const rawAmount = !isNaN(qty) && !isNaN(price) ? qty * price : NaN;

  const total = !isNaN(rawAmount) && rawAmount > 0 ? formatNumber(rawAmount) : "—";

  // Unit price derived from the structured quantity/unit breakdown. Guard
  // against zero/NaN quantity so we never divide by zero.
  const computedUnitPrice =
    !isNaN(rawAmount) && rawAmount > 0 && !isNaN(qty) && qty > 0
      ? rawAmount / qty
      : NaN;
  const unitPriceDisplay =
    !isNaN(computedUnitPrice) && computedUnitPrice > 0
      ? formatNumber(computedUnitPrice)
      : "—";
  const quantityDisplay = data.quantity
    ? `${data.quantity}${data.unit ? ` ${data.unit}` : ""}`
    : "—";

  const amountUsdc = !isNaN(rawAmount) && rawAmount > 0 ? rawAmount.toFixed(7) : "0";
  const maxSlippageAmount =
    !isNaN(rawAmount) && rawAmount > 0
      ? (rawAmount * (1 + slippageTolerance / 100)).toFixed(2)
      : "0.00";
  const simulation = estimateSorobanSimulation(rawAmount);

  const selfEscrow = isSelfEscrowAddress(address, data.sellerAddress);
  const isAddressValid = isValidStellarAddress(data.sellerAddress) && !selfEscrow;
  const isFormValid =
    data.commodity !== "" &&
    !isNaN(qty) && qty > 0 &&
    !isNaN(price) && price > 0 &&
    !isNaN(rawAmount) && rawAmount > 0 &&
    isAddressValid &&
    data.buyerRatio + data.sellerRatio === 100;

  const buyerLossBps = Math.round(data.buyerRatio * 100);
  const sellerLossBps = Math.round(data.sellerRatio * 100);

  const handleDisclaimerAccept = () => {
    setShowDisclaimer(false);
    void handleSubmit();
  };

  // Re-fetches the prepared unsigned XDR (re-running the prepare flow) and
  // resets the countdown so the user can sign a fresh transaction.
  const handleRefreshXdr = async () => {
    if (refreshingXdr) return;
    setRefreshingXdr(true);
    setError(null);
    try {
      const refreshed = await prepareTradeXdr();
      setPreparedXdr(refreshed.xdr);
      setXdrMaxTime(refreshed.maxTime);
      setXdrExpired(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh transaction");
    } finally {
      setRefreshingXdr(false);
    }
  };

  const handleSubmit = async () => {
    // Action de-duplication window preventing double-submit (rapid triple-click yields single intent)
    const dedupKey = `create-trade:${data.sellerAddress}:${amountUsdc}:${buyerLossBps}`;
    const dedup = shouldDedup(dedupKey);
    if (dedup.dedup || submittingRef.current) return;
    if (!isAuthenticated || !token) {
      setError("Please connect and authenticate your wallet first.");
      return;
    }

    if (selfEscrow) {
      setError("Buyer and seller Stellar addresses cannot be identical.");
      return;
    }

    if (!isFormValid) {
      setError("Please complete all required fields with valid values before submitting.");
      return;
    }

    // Validate against the shared domain schema — same rules the backend
    // enforces — so we never fire a request the server will reject with a 400.
    const payload = {
      sellerAddress: data.sellerAddress.trim(),
      amountUsdc,
      buyerLossBps,
      sellerLossBps,
    };
    const parsed = createTradeInputSchema.safeParse(payload);
    if (!parsed.success) {
      const errs = fieldErrors(parsed.error);
      setError(errs._form ?? Object.values(errs)[0] ?? "Trade details are invalid.");
      return;
    }

    // Offline path: enqueue locally with an idempotency key so the trade is
    // replayed automatically once connectivity returns.
    if (isOffline) {
      try {
        const idempotencyKey = getOrCreateIdempotencyKey(dedupKey);
        enqueue({
          id: idempotencyKey,
          type: "create-trade",
          payload: parsed.data,
          idempotencyKey,
          createdAt: Date.now(),
        });
        registerAction(dedupKey);
        setQueuedOffline(true);
        setError(null);
        addToastWithCorrelation({
          type: "info",
          title: translateCopy("Trade queued offline"),
          message: translateCopy(
            "Your trade was saved locally and will be submitted automatically when you reconnect."
          ),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to queue trade offline.");
      }
      return;
    }

    try {
      // Action de-duplication window preventing double-submit (rapid triple-click yields single intent)
      const dedupKey = `create-trade:${data.sellerAddress}:${amountUsdc}:${buyerLossBps}`;
      const dedup = shouldDedup(dedupKey);
      if (dedup.dedup) return;
      if (!isAuthenticated || !token) {
        setError("Please connect and authenticate your wallet first.");
        return;
      }

      submittingRef.current = true;
      setLoading(true);
      setError(null);

      const result = await submitTradeCreation({
        token,
        payload: parsed.data,
        idempotencyKey: getOrCreateIdempotencyKey(dedupKey),
        correlationId: generateCorrelationId(),
      });

      registerAction(dedupKey);
      clearIdempotencyKey(dedupKey);
      setTxHash(result.transactionHash);
      setTradeId(result.tradeId);
      onCreated?.(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create trade.");
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-medium">{translateCopy("You are currently offline")}</p>
          <p className="mt-1">
            {translateCopy(
              "Submitting now will queue this trade locally with an idempotency key and replay it automatically once connectivity returns."
            )}
          </p>
        </div>
      )}

      {queuedOffline && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <p className="font-medium">{translateCopy("Trade queued offline")}</p>
          <p className="mt-1">
            {translateCopy(
              "It will be submitted automatically when you reconnect."
            )}
          </p>
          <Link
            href="/offline-queue"
            className="mt-2 inline-block font-medium underline"
          >
            {translateCopy("Open Offline Queue Inspector")}
          </Link>
        </div>
      )}

      <div className="rounded-lg border border-border-default bg-surface-default p-4">
        <ReviewRow label={translateCopy("Commodity")} value={data.commodity || "—"} />
        <ReviewRow label={translateCopy("Quantity")} value={quantityDisplay} />
        <ReviewRow label={translateCopy("Unit Price")} value={unitPriceDisplay} />
        <ReviewRow label={translateCopy("Total")} value={total} />
        <ReviewRow label={translateCopy("Seller Address")} value={data.sellerAddress || "—"} />
        <ReviewRow
          label={translateCopy("Delivery Window")}
          value={formatDeliveryWindowSummary(data) || "—"}
        />
        <ReviewRow label={translateCopy("Max Slippage")} value={`${slippageTolerance}% (${maxSlippageAmount})`} />
        <ReviewRow label={translateCopy("Estimated Fee")} value={simulation.totalEstimatedFeeXlm} />
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {error}
        </div>
      )}

      {preparedXdr && xdrMaxTime && (
        <XdrCountdownBadge
          maxTime={xdrMaxTime}
          expired={xdrExpired}
          onExpire={() => setXdrExpired(true)}
          onRefresh={handleRefreshXdr}
          refreshing={refreshingXdr}
        />
      )}

      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setStep(2)}
          className="rounded-lg border border-border-default px-4 py-2 text-sm font-medium text-text-primary"
        >
          {translateCopy("Back")}
        </button>
        <button
          type="button"
          onClick={() => void handleSubmit()}
          disabled={loading || !isFormValid}
          className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {isOffline
            ? translateCopy("Queue Trade Offline")
            : translateCopy("Create Trade")}
        </button>
      </div>

      {pendingCount > 0 && (
        <p className="text-xs text-text-secondary">
          {translateCopy("Pending offline trades")}: {pendingCount}
        </p>
      )}

      {showDisclaimer && (
        <LegalDisclaimerModal
          onAccept={handleDisclaimerAccept}
          onClose={() => setShowDisclaimer(false)}
        />
      )}
    </div>
  );
}
