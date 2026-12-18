"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useEffect, useState, useCallback, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { StrKey } from "@stellar/stellar-sdk";
import { useAuth } from "@/hooks/useAuth";
import { api, ApiError, type ReputationResponse } from "@/lib/api";
import { summarizeReputation, NEW_PARTICIPANT_DESCRIPTION } from "@/lib/api/reputation";
import { RepScoreRing } from "@/components/ui/RepScoreRing";
import { ReputationRadar } from "@/components/ui/ReputationRadar";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { AlertCircle, RefreshCw, TrendingUp, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import { formatDate as formatLocalizedDate } from "@/lib/i18n";

function SkeletonReputationPage() {
  return (
    <div className="px-6 py-8 max-w-6xl mx-auto space-y-8">
      <div className="space-y-3">
        <Skeleton className="h-9 w-44" />
        <Skeleton className="h-4 w-72" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-bg-elevated rounded-lg border border-border-default p-8 flex flex-col items-center gap-4">
          <Skeleton className="h-32 w-32 rounded-full" />
          <Skeleton className="h-5 w-16" />
        </div>

        <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="bg-bg-elevated rounded-lg border border-border-default p-6 space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-7 w-16" />
            </div>
          ))}
        </div>
      </div>

      <div className="bg-bg-elevated rounded-lg border border-border-default">
        <div className="p-6 border-b border-border-default space-y-2">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-4 w-64" />
        </div>
        <div className="p-6 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between">
              <div className="space-y-1">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-5 w-12 rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function formatDate(iso: string): string {
  try {
    return formatLocalizedDate(iso);
  } catch {
    return iso;
  }
}

function getImpactColor(impact: number): string {
  if (impact > 0) return "text-status-success";
  if (impact < 0) return "text-status-danger";
  return "text-text-secondary";
}

function getImpactLabel(impact: number): string {
  if (impact > 0) return `+${impact}`;
  return `${impact}`;
}

function getEventIcon(type: string) {
  switch (type) {
    case "trade_completed":
      return <CheckCircle2 className="w-4 h-4 text-status-success" />;
    case "trade_initiated":
      return <Clock className="w-4 h-4 text-status-info" />;
    case "dispute_initiated":
      return <AlertTriangle className="w-4 h-4 text-status-warning" />;
    case "dispute_resolved":
      return <AlertCircle className="w-4 h-4 text-status-danger" />;
    default:
      return <TrendingUp className="w-4 h-4 text-text-secondary" />;
  }
}

function isStellarSecretKey(value: string): boolean {
  return value.startsWith("S") && StrKey.isValidEd25519SecretSeed(value);
}

export default function ReputationPage() {
  const {
    token,
    isAuthenticated,
    isWalletConnected,
    isLoading: authLoading,
    connectWallet,
    authenticate,
  } = useAuth();

  const [data, setData] = useState<ReputationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendWindow, setTrendWindow] = useState<"all" | "7d" | "30d" | "90d">("all");
  const [searchAddress, setSearchAddress] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const router = useRouter();

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = searchAddress.trim();
    if (!address) {
      setSearchError("Please enter a Stellar public address.");
      return;
    }
    if (isStellarSecretKey(address)) {
      setSearchError(
        "This looks like a secret key. Never share your secret key — enter a public G... address instead."
      );
      return;
    }
    if (!StrKey.isValidEd25519PublicKey(address)) {
      setSearchError("Invalid Stellar address. Enter a valid G... public key.");
      return;
    }
    setSearchError(null);
    router.push(`/reputation/${encodeURIComponent(address)}`);
  }

  const fetchReputation = useCallback(async () => {
    if (!token) return;

    setLoading(true);
    setError(null);

    try {
      const reputation = await api.reputation.getMyReputation(token);
      setData(reputation);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Failed to load reputation data");
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (isAuthenticated && token) {
      fetchReputation();
    }
  }, [isAuthenticated, token, fetchReputation]);

  const isPageLoading = authLoading || (isAuthenticated && loading);

  if (!isAuthenticated && !authLoading) {
    return (
      <div className="px-6 py-8 max-w-3xl mx-auto space-y-8">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold text-text-primary">
            {translateCopy("ui.reputation_8f3a1c2")}
          </h1>
          <p className="text-text-secondary">
            Look up any farmer&apos;s public reputation by Stellar address.
          </p>
        </div>

        <form onSubmit={handleSearch} className="space-y-2" noValidate>
          <label htmlFor="reputation-search" className="block text-sm font-medium text-text-primary">
            Farmer Stellar address
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="reputation-search"
              type="text"
              value={searchAddress}
              onChange={(e) => {
                setSearchAddress(e.target.value);
                if (searchError) setSearchError(null);
              }}
              placeholder="G..."
              aria-invalid={searchError ? true : undefined}
              aria-describedby={searchError ? "reputation-search-error" : undefined}
              className="flex-1 rounded-md border border-border-default bg-bg-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-gold"
            />
            <Button type="submit" variant="primary">
              Search
            </Button>
          </div>
          {searchError && (
            <p
              id="reputation-search-error"
              role="alert"
              className="flex items-center gap-2 text-sm text-status-danger"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              {searchError}
            </p>
          )}
        </form>

        <div className="flex flex-col items-center justify-center p-6 text-center space-y-6 border-t border-border-default pt-8">
          <div className="w-16 h-16 rounded-full bg-bg-elevated border border-border-default flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-gold" />
          </div>
          <h2 className="text-2xl font-bold text-text-primary">{translateCopy("ui.connect_wallet_234d7c8")}</h2>
          <p className="text-text-secondary max-w-md">
            {translateCopy("ui.please_connect_your_wallet_to_vi_a4f8c6d")}
          </p>
          <Button
            variant="primary"
            onClick={() => (isWalletConnected ? authenticate() : connectWallet())}
            disabled={authLoading}
          >
            {authLoading ? "Connecting..." : isWalletConnected ? "Sign In" : "Connect Freighter"}
          </Button>
        </div>
      </div>
    );
  }

  if (isPageLoading) {
    return <SkeletonReputationPage />;
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-bg-elevated border border-border-default flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-status-danger" />
        </div>
        <h2 className="text-xl font-semibold text-text-primary">{translateCopy("ui.failed_to_load_reputation_940a7ad")}</h2>
        <p className="text-text-secondary max-w-md">{error}</p>
        <Button variant="primary" onClick={fetchReputation}>
          <RefreshCw className="w-4 h-4 mr-2" />
          {translateCopy("ui.try_again_cef2fe0")}
        </Button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center space-y-6">
        <div className="w-16 h-16 rounded-full bg-bg-elevated border border-border-default flex items-center justify-center">
          <TrendingUp className="w-8 h-8 text-text-secondary" />
        </div>
        <h2 className="text-2xl font-bold text-text-primary">{translateCopy("ui.no_reputation_data_8b0fe48")}</h2>
        <p className="text-text-secondary max-w-md">
          {translateCopy("ui.your_reputation_will_be_calculat_af47dce")}
        </p>
      </div>
    );
  }

  const summary = summarizeReputation(data);
  const ringScore = summary.ringScore;

  const scoreFactors = [
    {
      label: "Settlement Reliability",
      weight: "50%",
      score: Math.min(100, Math.round(summary.successRate)),
    },
    {
      label: "Dispute Resolution Ratio",
      weight: "30%",
      score:
        data.totalTrades > 0
          ? Math.max(0, Math.round(((data.totalTrades - data.disputedTrades) / data.totalTrades) * 100))
          : 100,
    },
    {
      label: "Completion Volume",
      weight: "20%",
      score: Math.min(100, data.completedTrades * 10),
    },
  ];

  const filteredHistory = data.history.filter((item) => {
    if (trendWindow === "all") return true;
    const days = trendWindow === "7d" ? 7 : trendWindow === "30d" ? 30 : 90;
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const ts = Da

/* … truncated 7751 chars — edit only what you need near the top … */
