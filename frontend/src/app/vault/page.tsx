"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signTransaction } from "@stellar/freighter-api";
import {
  AuditLogCard,
  ContractManifestCard,
  ReleaseSequenceCard,
  VaultFooter,
  VaultHero,
  VaultValueCard,
  YieldChart,
} from "@/components/vault";
import { DriverManifestForm, LoadingState, StalenessIndicator, type DriverManifestData } from "@/components/ui";
import { CollateralBreakdown } from "@/components/vault/CollateralBreakdown";
import { useAuth } from "@/hooks/useAuth";
import { formatDate } from "@/lib/i18n";
import { useWallet } from "@/hooks/useWallet";
import { BalanceDisplay } from "@/components/wallet/BalanceDisplay";
import { formatDateTime, formatNumber } from "@/lib/i18n/format";
import {
  api,
  apiConfig,
  ApiError,
  type TradeStatsResponse,
  type TradeListResponse,
} from "@/lib/api";
import { getOrCreateIdempotencyKey, clearIdempotencyKey } from "@/lib/idempotency";

const FOOTER_CONTENT = {
  version: "V4.8.2",
  links: [
    { label: "Privacy Protocol", href: "/settings" },
    { label: "Compliance", href: "/vault" },
    { label: "Audit Report", href: "/vault/manage" },
  ],
  socialLinks: [
    { platform: "x" as const, href: "https://x.com" },
    { platform: "instagram" as const, href: "https://www.instagram.com" },
    { platform: "tiktok" as const, href: "https://www.tiktok.com" },
    { platform: "discord" as const, href: "https://discord.com" },
  ],
};

const PARTNERS = [
  "Stellar",
  "Mercury Custody",
  "Afrex Agro",
  "Chainproof",
  "Frontier Trade",
  "SiloBank",
];

export default function VaultPage() {
  const router = useRouter();
  const {
    shortAddress,
    address,
    token,
    isAuthenticated,
    isWalletConnected,
    isWalletDetected,
    isLoading: authLoading,
    connectWallet,
    authenticate,
  } = useAuth();

  const { balance, asset, loading: balanceLoading, refetch: refetchBalance } = useWallet();

  const [stats, setStats] = useState<TradeStatsResponse | null>(null);
  const [recentTrades, setRecentTrades] = useState<TradeListResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [usingCache, setUsingCache] = useState(false);
  const cacheKey = useMemo(() => `amana:vault-cache:${address ?? "anon"}`, [address]);

  const [isManifestOpen, setIsManifestOpen] = useState(false);
  const [manifestData, setManifestData] = useState<DriverManifestData | null>(null);
  const [manifestStatus, setManifestStatus] = useState<string | null>(null);

  const fetchVaultData = useCallback(async (silent = false) => {
    if (!token) return;

    if (!silent) {
      setLoading(true);
      setError(null);
    }

    try {
      const [statsData, tradesData] = await Promise.all([
        api.trades.getStats(token),
        api.trades.list(token, { limit: 5 }),
      ]);
      setStats(statsData);
      setRecentTrades(tradesData);
      setOffline(false);
      setUsingCache(false);
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ stats: statsData, trades: tradesData }));
      } catch {}
    } catch (err) {
      const isOffline = offline || (typeof navigator !== "undefined" && navigator.onLine === false);
      if (isOffline) {
        try {
          const cached = localStorage.getItem(cacheKey);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              stats?: TradeStatsResponse;
              trades?: TradeListResponse;
            };
            if (parsed.stats) setStats(parsed.stats);
            if (parsed.trades) setRecentTrades(parsed.trades);
            setUsingCache(true);
            setOffline(true);
            setError(null);
            return;
          }
        } catch {}
      }
      if (!silent) setError(err instanceof Error ? err.message : "Failed to load vault data");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token, offline, cacheKey]);

  // Silent 60s poll; suspended while the tab is hidden, refreshed on re-focus.
  useEffect(() => {
    if (!isAuthenticated || !token) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer === null) timer = setInterval(() => void fetchVaultData(true), 60_000);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        void fetchVaultData(true);
        start();
      }
    };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isAuthenticated, token, fetchVaultData]);

  useEffect(() => {
    if (isAuthenticated && token) {
      void fetchVaultData();
    }
  }, [isAuthenticated, token, fetchVaultData]);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => {
      setOffline(false);
      void fetchVaultData();
    };
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, [fetchVaultData]);

  const walletStatus = authLoading
    ? "Checking wallet"
    : isAuthenticated
      ? "Authenticated"
      : isWalletConnected
        ? "Wallet linked"
        : isWalletDetected
          ? "Permission required"
          : "Freighter not detected";

  const vaultValue = stats?.totalVolume ?? 0;
  const escrowId = stats ? `${stats.totalTrades}-AX` : "0-AX";
  const sequenceId = stats ? `${stats.openTrades}-AF` : "0-AF";

  const auditEntries =
    recentTrades?.items.slice(0, 3).map((trade, index) => ({
      type:
        index === 0
          ? ("biometric" as const)
          : index === 1
            ? ("multi-sig" as const)
            : ("ledger" as const),
      title: `Trade ${trade.status.toLowerCase().replace(/_/g, " ")}`,
      metadata: `${formatDateTime(trade.updatedAt)} - ${trade.tradeId}`,
    })) ?? [
      {
        type: "ledger" as const,
        title: "No recent activity",
        metadata: "Connect wallet to view",
      },
    ];

  const lockedCngn = (recentTrades?.items ?? [])
    .filter((trade) => ["FUNDED", "DELIVERED", "DISPUTED"].includes(trade.status))
    .reduce((sum, trade) => sum + (Number.parseFloat(trade.amountCngn) || 0), 0);

  const isEmpty =
    !loading && isAuthenticated && stats?.totalTrades === 0 && recentTrades?.items.length === 0;

  const manifestTrade =
    recentTrades?.items.find((trade) => ["FUNDED", "DELIVERED"].includes(trade.status)) ??
    recentTrades?.items[0];
  const releaseTrade = recentTrades?.items.find((trade) => ["FUNDED", "DELIVERED"].includes(trade.status));

  const handleReviewRelease = () => {
    if (releaseTrade) router.push(`/trades/${encodeURIComponent(releaseTrade.tradeId)}`);
  };

  const manifestSubmittingRef = useRef(false);

  const handleManifestComplete = async (data: DriverManifestData) => {
    if (manifestSubmittingRef.current) return;
    if (!token || !manifestTrade) {
      setManifestStatus("Connect your wallet and open a funded trade first.");
      return;
    }

    manifestSubmittingRef.current = true;
    setManifestStatus(null);

    const scopeKey = `trade:${manifestTrade.tradeId}:manifest`;
    const idempotencyKey = getOrCreateIdempotencyKey(address, scopeKey);

    try {
      const expectedDeliveryAt =
        manifestTrade.eta ?? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const response = await api.trades.submitManifest(
        token,
        manifestTrade.tradeId,
        {
          driverName: data.driverName,
          driverPhone: data.driverPhone,
          vehicleRegistration: data.licensePlate,
          routeDescription: "Driver manifest submitted from vault.",
          expectedDeliveryAt,
        },
        { idempotencyKey },
      );

      const signResult = await signTransaction(response.unsignedXdr, {
        networkPassphrase: apiConfig.getStellarNetworkPassphrase(),
      });

      if (signResult.error !== undefined) {
        throw new Error(signResult.error.message || "Failed to sign manifest transaction");
      }
      if (!signResult.signedTxXdr) {
        throw new Error("No signed manifest transaction returned");
      }

      const submitResponse = await fetch(apiConfig.getStellarRpcUrl(), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "sendTransaction",
          params: { transaction: signResult.signedTxXdr },
        }),
      });
      const submitResult = await submitResponse.json();

      if (submitResult.error) {
        throw new Error(submitResult.error.message || "Manifest transaction submission failed");
      }

      clearIdempotencyKey(address, scopeKey);
      setManifestData(data);
      setManifestStatus(`Manifest submitted for trade ${manifestTrade.tradeId}.`);
      setIsManifestOpen(false);
    } catch (err) {
      const isConflict =
        (err instanceof ApiError && err.status === 409) ||
        (typeof err === "object" && err !== null && ("status" in err && (err as { status: unknown }).status === 409)) ||
        (err instanceof Error && /409|conflict|already[- ]processed/i.test(err.message));

      if (isConflict) {
        clearIdempotencyKey(address, scopeKey);
        setManifestStatus(`Manifest was already submitted for trade ${manifestTrade.tradeId}.`);
        setIsManifestOpen(false);
      } else {
        setManifestStatus(
          err instanceof ApiError || err instanceof Error
            ? err.message
            : "Failed to submit manifest",
        );
      }
    } finally {
      manifestSubmittingRef.current = false;
    }
  };

  return (
    <section className="min-h-full bg-bg-primary px-6 py-8 lg:px-10">
      <div className="max-w-7xl mx-auto space-y-8">
        {/* Page header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-text-primary">{translateCopy("ui.vault_overview_4ce764e")}</h1>
            <p className="text-xs text-text-secondary mt-0.5">
              {translateCopy("ui.your_escrow_positions_and_custod_2b5401d")}
            </p>
          </div>
          <Link
            href="/vault/manage"
            className="flex items-center gap-2 rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-text-inverse hover:bg-gold-hover transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="1" y="3" width="14" height="11" rx="1.5" />
              <circle cx="8" cy="8.5" r="2" />
              <path d="M8 3V1" />
            </svg>
            {translateCopy("ui.manage_vault_e06a8cf")}
          </Link>
        </div>

        {/* Vault identity / wallet connection */}
        <div className="rounded-2xl border border-border-default bg-card p-4 md:p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-text-secondary">
                {translateCopy("ui.vault_identity_c1fb7c1")}
              </p>
              <p className="mt-1 text-sm text-text-primary">
                {shortAddress ?? "No connected wallet"}
              </p>
              {isAuthenticated && balance !== null && (
                <BalanceDisplay
                  label={translateCopy("ui.balance_802dc02")}
                  balance={balance}
                  asset={asset}
                  loading={balanceLoading}
                  onRefresh={() => void refetchBalance()}
                />
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="rounded-full bg-bg-elevated px-3 py-1 text-xs text-text-secondary">
                {walletStatus}
              </span>
              {!isAuthenticated && (
                <button
                  onClick={() => (isWalletConnected ? authenticate() : connectWallet())}
                  disabled={authLoading}
                  className="rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-text-inverse transition-colors hover:bg-gold-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {authLoading
                    ? "Loading..."
                    : isWalletConnected
                      ? "Sign In"
                      : "Connect Freighter"}
                </button>
              )}
            </div>
          </div>
        </div>

        <YieldChart data={[]} />

        {/* Loading skeleton */}
        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true" aria-label={translateCopy("ui.loading_vault_data_8cfa64c")}>
            <LoadingState variant="card" rows={3} />
            <LoadingState variant="card" rows={3} />
            <LoadingState variant="card" rows={2} />
            <LoadingState variant="card" rows={2} />
          </div>
        )}

        {/* Staleness banner when serving cached data */}
        {usingCache && !loading && (
          <StalenessIndicator
            label="You're offline. Showing last known vault balances."
          />
        )}

        {/* Error state with retry */}
        {error && !loading && (
          <div
            role="alert"
            className="rounded-lg border border-status-danger/20 bg-status-danger/10 px-4 py-5 text-center"
          >
            <p className="text-sm text-status-danger">
              {offline
                ? usingCache
                  ? "You're offline. Showing last known balances."
                  : "You're offline. Reconnect to load your vault balances."
                : error}
            </p>
            <button
              onClick={() => void fetchVaultData(false)}
              className="mt-3 rounded-lg border border-border-default px-4 py-1.5 text-xs font-medium text-text-secondary hover:border-border-hover hover:text-text-primary transition-colors"
            >
              {translateCopy("common.retry")}
            </button>
          </div>
        )}

        {/* Empty state */}
        {isEmpty && (
          <div className="rounded-2xl border border-border-default bg-card p-8 text-center">
            <p className="text-text-muted text-sm">{translateCopy("ui.no_trades_yet_create_a_trade_to__922412e")}</p>
            <Link
              href="/trades/create"
              className="mt-4 inline-flex rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-text-inverse hover:bg-gold-hover transition-colors"
            >
              {translateCopy("ui.create_trade_2747e94")}
            </Link>
          </div>
        )}

        {/* Main content — hidden while loading */}
        {!loading && (!error || usingCache) && (
          <>
            {/* Driver manifest */}
            <div className="rounded-2xl border border-border-default bg-card p-4 md:p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <p className="text-sm font-medium text-text-secondary">{translateCopy("ui.driver_vehicle_manifest_3fdf622")}</p>
                <button
                  onClick={() => setIsManifestOpen(true)}
                  className="rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-text-inverse transition-colors hover:bg-gold-hover"
                >
                  {translateCopy("ui.log_driver_details_74e4dc8")}
                </button>
              </div>
              {manifestStatus && (
                <div className="mt-4 rounded-lg border border-border-default bg-bg-elevated p-3 text-sm text-text-primary">
                  {manifestStatus}
                </div>
              )}
              {manifestData && (
                <div className="mt-4 rounded-lg border border-border-default bg-bg-elevated p-3 text-sm text-text-primary">
                  <p><strong>{translateCopy("ui.driver_b5b7f6b")}</strong> {manifestData.driverName}</p>
                  <p><strong>{translateCopy("ui.phone_daeea4d")}</strong> {manifestData.driverPhone}</p>
                  <p><strong>{translateCopy("ui.license_de13bf1")}</strong> {manifestData.licensePlate}</p>
                </div>
              )}
            </div>

            <CollateralBreakdown
              available={Number.parseFloat(balance ?? "0") || 0}
              locked={lockedCngn}
            />

            <VaultHero
              escrowId={escrowId}
              custodyType={isAuthenticated ? "Institutional Custody" : "Pending Wallet Authorization"}
              status={
                isAuthenticated
                  ? stats?.openTrades
                    ? "Funds Locked"
                    : "No Active Trades"
                  : "Awaiting Wallet Link"
              }
              isSecured={isAuthenticated}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              <div className="md:col-span-2 lg:col-span-2">
                <ReleaseSequenceCard
                  sequenceId={sequenceId}
                  steps={[
                    {
                      label: "Agreement",
                      date: stats ? `${stats.totalTrades} trades` : "—",
                      status: "completed",
                    },
                    {
                      label: "Active Trades",
                      date: isAuthenticated
                        ? `${stats?.openTrades ?? 0} open`
                        : "Wallet pending",
                      status: "in-progress",
                    },
                    {
                      label: "Total Volume",
                      date: `$${formatNumber(vaultValue)}`,
                      status: "pending",
                    },
                  ]}
                />
              </div>

              <div>
                <VaultValueCard
                  value={vaultValue}
                  currency="USD"
                  isInsured={isAuthenticated}
                  onReleaseFunds={releaseTrade ? handleReviewRelease : undefined}
                />
              </div>

              <div className="md:col-span-2 lg:col-span-2">
                <ContractManifestCard
                  contractId={recentTrades?.items[0]?.tradeId ?? "No active trades"}
                  agreementDate={
                    recentTrades?.items[0]?.createdAt
                      ? formatDate(recentTrades.items[0].createdAt)
                      : "—"
                  }
                  settlementType="Immediate / Fiat-Backed"
                  originParty={{
                    initials: "BY",
                    name: recentTrades?.items[0]?.buyerAddress
                      ? `${recentTrades.items[0].buyerAddress.slice(0, 8)}...`
                      : "Buyer",
                    color: "teal",
                  }}
                  recipientParty={{
                    initials: "SL",
                    name: recentTrades?.items[0]?.sellerAddress
                      ? `${recentTrades.items[0].sellerAddress.slice(0, 8)}...`
                      : "Seller",
                    color: "emerald",
                  }}
                  onExportPdf={() => window.print()}
                />
              </div>

              <div>
                <AuditLogCard entries={auditEntries} isLiveSync={isAuthenticated} />
              </div>

              <div className="md:col-span-2 lg:col-span-3 rounded-2xl border border-border-default bg-card p-5">
                <p className="text-xs uppercase tracking-[0.22em] text-gold">{translateCopy("ui.partner_network_0e05b9c")}</p>
                <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
                  {PARTNERS.map((partner) => (
                    <div
                      key={partner}
                      className="rounded-xl border border-border-default bg-bg-elevated px-3 py-4 text-center text-sm font-medium text-text-secondary"
                    >
                      {partner}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        <DriverManifestForm
          isOpen={isManifestOpen}
          onDismiss={() => setIsManifestOpen(false)}
          onComplete={handleManifestComplete}
        />

        <VaultFooter
          version={FOOTER_CONTENT.version}
          links={FOOTER_CONTENT.links}
          socialLinks={FOOTER_CONTENT.socialLinks}
        />
      </div>
    </section>
  );
}
