"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/useAuth";
import { formatDate } from "@/lib/i18n";
import { api, ApiError, TradeResponse, TradeStatsResponse } from "@/lib/api";
import { BentoCard } from "@/components/ui/BentoCard";
import { Activity, CreditCard, CheckCircle2, AlertCircle } from "lucide-react";
import { SkeletonCard } from "@/components/ui/SkeletonCard";
import { SkeletonList } from "@/components/ui/SkeletonList";
import { Skeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/ErrorState";
import { useUIStore } from "@/store/uiStore";
import { formatNumber } from "@/lib/i18n/format";
import { formatMoney, formatNaira } from "@/lib/exchangeRate";

export default function DashboardPage() {
  const {
    token,
    isAuthenticated,
    isWalletConnected,
    isLoading: authLoading,
    connectWallet,
    authenticate,
  } = useAuth();
  const currencyDisplay = useUIStore((s) => s.currencyDisplay);
  
  const [stats, setStats] = useState<TradeStatsResponse | null>(null);
  const [completedTrades, setCompletedTrades] = useState(0);
  const [recentTrades, setRecentTrades] = useState<TradeResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async (signal?: AbortSignal) => {
    if (!isAuthenticated || !token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [statsData, tradesData] = await Promise.all([
        api.trades.getStats(token),
        api.trades.list(token, { page: 1, limit: 100 }),
      ]);

      if (signal?.aborted) return;

      setStats(statsData);
      setRecentTrades(tradesData.items.slice(0, 5));

      const allTrades = [...tradesData.items];
      for (let page = 2; page <= tradesData.pagination.totalPages; page += 1) {
        const pageData = await api.trades.list(token, { page, limit: 100 });
        allTrades.push(...pageData.items);
      }
      if (signal?.aborted) return;
      setCompletedTrades(
        allTrades.filter((trade) => {
          const status = trade.status.toUpperCase();
          return status === "SETTLED" || status === "COMPLETED";
        }).length,
      );
    } catch (err) {
      if (signal?.aborted) return;
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to load dashboard data");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [isAuthenticated, token]);

  useEffect(() => {
    const controller = new AbortController();
    fetchDashboardData(controller.signal);
    return () => controller.abort();
  }, [fetchDashboardData]);

  const formatTotalVolume = (volume: number) => {
    if (currencyDisplay === "NGN" || currencyDisplay === "cNGN") {
      return formatNaira(volume);
    }
    return formatMoney(volume, currencyDisplay);
  };

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-bg-elevated border border-border-default flex items-center justify-center mb-4">
          <AlertCircle className="w-8 h-8 text-gold" />
        </div>
        <h2 className="text-2xl font-bold text-text-primary">{translateCopy("ui.connect_wallet_234d7c8")}</h2>
        <p className="text-text-secondary max-w-md">
          {translateCopy("ui.please_connect_your_wallet_to_ac_5e32708")}
        </p>
        <button
          onClick={() => (isWalletConnected ? authenticate() : connectWallet())}
          disabled={authLoading}
          className="rounded-lg bg-gold px-5 py-2.5 text-sm font-semibold text-text-inverse transition-colors hover:bg-gold-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {authLoading ? "Connecting..." : isWalletConnected ? "Sign In" : "Connect Freighter"}
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="p-6 max-w-7xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="space-y-3">
            <Skeleton className="h-9 w-44" />
            <Skeleton className="h-4 w-72" />
          </div>
          <Skeleton className="h-10 w-32 rounded-lg" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <SkeletonCard key={index} />
          ))}
        </div>

        <div className="rounded-xl border border-border-default bg-bg-card p-5 space-y-4">
          <div className="flex justify-between items-end">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-14" />
          </div>
          <SkeletonList rows={4} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6">
        <ErrorState
          title={translateCopy("ui.try_again_cef2fe0")}
          message={error}
          onRetry={() => fetchDashboardData()}
        />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500">
      {/* Header Section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-text-primary">{translateCopy("ui.dashboard_d87f47b")}</h1>
          <p className="text-text-secondary mt-1">{translateCopy("ui.overview_of_your_agricultural_tr_d2a1d58")}</p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/trades/create"
            className="px-5 py-2.5 bg-gold text-text-inverse font-semibold rounded-lg hover:bg-gold-hover transition-colors shadow-glow-gold"
          >
            {translateCopy("ui.create_trade_2747e94")}
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <BentoCard 
          title={translateCopy("ui.total_volume_eb89096")}
          icon={<CreditCard className="w-5 h-5" />}
          glowVariant="gold"
        >
          <div className="text-3xl font-bold text-text-primary mt-2">
            {stats?.totalVolume ? formatTotalVolume(stats.totalVolume) : formatTotalVolume(0)}
          </div>
          <div className="text-sm text-text-secondary mt-1">
            {translateCopy("ui.total_historical_trade_volume_aa4655d")}
          </div>
        </BentoCard>

        <BentoCard 
          title={translateCopy("ui.active_trades_ee8d911")}
          icon={<Activity className="w-5 h-5" />}
          glowVariant="emerald"
        >
          <div className="text-3xl font-bold text-text-primary mt-2">
            {stats?.openTrades || 0}
          </div>
          <div className="text-sm text-status-success mt-1">
            {translateCopy("ui.currently_in_progress_91d2aec")}
          </div>
        </BentoCard>

        <BentoCard 
          title={translateCopy("ui.completed_trades_cfc3825")}
          icon={<CheckCircle2 className="w-5 h-5" />}
        >
          <div className="text-3xl font-bold text-text-primary mt-2">
            {completedTrades}
          </div>
          <div className="text-sm text-text-secondary mt-1">
            {translateCopy("ui.successfully_settled_2cb5457")}
          </div>
        </BentoCard>

        <BentoCard 
          title={translateCopy("ui.total_trades_002b416")}
          icon={<AlertCircle className="w-5 h-5" />}
        >
          <div className="text-3xl font-bold text-text-primary mt-2">
            {stats?.totalTrades || 0}
          </div>
          <div className="text-sm text-text-secondary mt-1">
            {translateCopy("ui.lifetime_trades_created_cd4e5e1")}
          </div>
        </BentoCard>
      </div>

      {/* Recent Activity Section */}
      <div className="space-y-4">
        <div className="flex justify-between items-end">
          <h2 className="text-xl font-semibold text-text-primary">{translateCopy("ui.recent_trades_28436af")}</h2>

/* … truncated 4546 chars — edit only what you need near the top … */
