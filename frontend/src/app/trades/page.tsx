"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useAnalytics } from "@/components/AnalyticsProvider";
import { useToast } from "@/hooks/useToast";
import { formatDate as formatLocalizedDate } from "@/lib/i18n";
import { api, ApiError, TradeResponse } from "@/lib/api";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { NavButton } from "@/components/ui/Navigation";
import { TradeStatusBadge } from "@/components/trade/TradeStatusBadge";
import { downloadTradesExport } from "@/lib/exportTrades";

type TradeStatus = "all" | "active" | "pending" | "completed" | "disputed";
type TradeRole = "all" | "buyer" | "seller" | "mediator";

const FILTERS: { label: string; value: TradeStatus }[] = [
  { label: "All", value: "all" },
  { label: "Active", value: "active" },
  { label: "Pending", value: "pending" },
  { label: "Completed", value: "completed" },
  { label: "Disputed", value: "disputed" },
];

const PAGE_SIZE = 100;

const STATUS_VALUES: TradeStatus[] = ["all", "active", "pending", "completed", "disputed"];
const ROLE_VALUES: TradeRole[] = ["all", "buyer", "seller", "mediator"];

function parseStatus(value: string | null): TradeStatus {
  return STATUS_VALUES.includes(value as TradeStatus) ? (value as TradeStatus) : "all";
}

function parseRole(value: string | null): TradeRole {
  return ROLE_VALUES.includes(value as TradeRole) ? (value as TradeRole) : "all";
}

function parsePage(value: string | null): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

const ROLE_FILTERS: { label: string; value: TradeRole }[] = [
  { label: "All", value: "all" },
  { label: "As Buyer", value: "buyer" },
  { label: "As Seller", value: "seller" },
  { label: "As Mediator", value: "mediator" },
];

const ROLE_EMPTY_MESSAGES: Record<Exclude<TradeRole, "all">, { title: string; body: string }> = {
  buyer: { title: "No trades as buyer", body: "You haven't bought anything yet. Trades where you are the buyer will appear here." },
  seller: { title: "No trades as seller", body: "You haven't listed anything yet. Trades where you are the seller will appear here." },
  mediator: { title: "No trades as mediator", body: "You haven't been assigned as a mediator on any trade yet." },
};

function isMediator(trade: TradeResponse, addr?: string | null) {
  if (!addr) return false;
  const a = addr.toLowerCase();
  return (
    trade.mediatorAddress?.toLowerCase() === a ||
    Boolean(trade.mediatorAllowlist?.some((m) => m.toLowerCase() === a))
  );
}

function matchesStatus(status: string, filter: TradeStatus) {
  if (filter === "all") return true;
  const normalized = status.toLowerCase().replace(/_/g, "-");
  if (filter === "active") return ["funded", "active", "delivered", "in-transit"].includes(normalized);
  if (filter === "pending") return ["created", "pending", "pending-signature"].includes(normalized);
  if (filter === "completed") return ["completed", "settled", "released", "resolved"].includes(normalized);
  return normalized === "disputed";
}

function TradesTableSkeleton() {
  return (
    <div className="rounded-lg border border-border-default overflow-hidden shadow-elev-1">
      {/* Header: surface-1 (card level) */}
      <div className="border-b border-border-default bg-surface-1 px-4 py-3">
        <div className="grid grid-cols-5 gap-4">
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      {/* Rows: surface-0 (canvas) */}
      <div className="divide-y divide-border-default bg-surface-0">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="grid grid-cols-5 gap-4 px-4 py-4">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

function TradesPageContent() {
  const { token, address, isAuthenticated } = useAuth();
  const { trackApiFailure, trackFunnelStep } = useAnalytics();
  const { addToast } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [activeFilter, setActiveFilter] = useState<TradeStatus>(() => parseStatus(searchParams.get("status")));
  const [activeRole, setActiveRole] = useState<TradeRole>(() => parseRole(searchParams.get("role")));
  const [page, setPage] = useState(() => parsePage(searchParams.get("page")));
  const [trades, setTrades] = useState<TradeResponse[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Keep local filter state in sync with the URL so browser back/forward
  // navigation restores previous filter states.
  useEffect(() => {
    setActiveFilter(parseStatus(searchParams.get("status")));
    setActiveRole(parseRole(searchParams.get("role")));
    setPage(parsePage(searchParams.get("page")));
  }, [searchParams]);

  function updateQuery(next: { status?: TradeStatus; role?: TradeRole; page?: number }) {
    const params = new URLSearchParams(searchParams.toString());
    const status = next.status ?? activeFilter;
    const role = next.role ?? activeRole;
    const nextPage = next.page ?? page;

    if (status === "all") params.delete("status");
    else params.set("status", status);

    if (role === "all") params.delete("role");
    else params.set("role", role);

    if (nextPage <= 1) params.delete("page");
    else params.set("page", String(nextPage));

    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  useEffect(() => {
    const controller = new AbortController();

    async function fetchTrades() {
      if (!isAuthenticated || !token) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const response = await api.trades.list(token, {
          page,
          limit: PAGE_SIZE,
          status: activeFilter === "all" ? undefined : activeFilter,
        });
        if (controller.signal.aborted) return;
        setTrades(response.items);
        setTotalPages(Math.max(1, response.pagination.totalPages));
      } catch (err) {
        if (controller.signal.aborted) return;
        let errorMessage = "Failed to load trades";
        let status = 0;

        if (err instanceof ApiError) {
          errorMessage = err.message;
          status = err.status ?? 0;
        } else if (err instanceof Error) {
          errorMessage = err.message;
        }

        trackApiFailure("/trades", status, { message: errorMessage });
        setError(errorMessage);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    fetchTrades();

    return () => controller.abort();
  }, [token, isAuthenticated, page, activeFilter, trackApiFailure]);

  useEffect(() => {
    trackFunnelStep("trade_page_view", { filter: activeFilter, role: activeRole });
  }, [activeFilter, activeRole, trackFunnelStep]);

  const filteredTrades = useMemo(() => {
    const normalizedAddress = address?.toLowerCase();
    return trades.filter((trade) => {
      if (!matchesStatus(trade.status, activeFilter)) return false;
      if (activeRole === "buyer") return trade.buyerAddress.toLowerCase() === normalizedAddress;
      if (activeRole === "seller") return trade.sellerAddress.toLowerCase() === normalizedAddress;
      if (activeRole === "mediator") return isMediator(trade, address);
      return true;
    });
  }, [trades, activeFilter, activeRole, address]);

  async function handleExport(format: "csv" | "json") {
    if (!token) return;
    try {
      const exportRows: TradeResponse[] = [];
      let exportPage = 1;
      let exportTotalPages = 1;
      do {
        const response = await api.trades.list(token, {
          page: exportPage,
          limit: PAGE_SIZE,
          status: activeFilter === "all" ? undefined : activeFilter,
        });
        exportRows.push(...response.items);
        exportTotalPages = response.pagination.totalPages;
        exportPage += 1;
      } while (exportPage <= exportTotalPages);

      const normalizedAddress = address?.toLowerCase();
      const rows = exportRows.filter((trade) => {
        if (activeRole === "buyer") return trade.buyerAddress.toLowerCase() === normalizedAddress;
        if (activeRole === "seller") return trade.sellerAddress.toLowerCase() === normalizedAddress;
        if (activeRole === "mediator") return isMediator(trade, address);
        return true;
      });

      downloadTradesExport(rows, format);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to export trades";
      addToast({ type: "error", message });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{translateCopy("trades.title", "Trades")}</h1>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => handleExport("csv")}>
            Export CSV
          </Button>
          <Button variant="secondary" onClick={() => handleExport("json")}>
            Export JSON
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Button
            key={filter.value}
            variant={activeFilter === filter.value ? "primary" : "secondary"}
            onClick={() => {
              setActiveFilter(filter.value);
              setPage(1);
              updateQuery({ status: filter.value, page: 1 });
            }}
          >
            {filter.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {ROLE_FILTERS.map((filter) => (
          <Button
            key={filter.value}
            variant={activeRole === filter.value ? "primary" : "secondary"}
            onClick={() => {
              setActiveRole(filter.value);
              setPage(1);
              updateQuery({ role: filter.value, page: 1 });
            }}
          >
            {filter.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <TradesTableSkeleton />
      ) : error ? (
        <div className="rounded-lg border border-border-default bg-surface-0 p-6 text-center">
          <p className="text-sm text-text-secondary">{error}</p>
        </div>
      ) : filteredTrades.length === 0 ? (
        <div className="rounded-lg border border-border-default bg-surface-0 p-6 text-center">
          <p className="text-sm text-text-secondary">
            {activeRole === "all"
              ? "No trades found."
              : ROLE_EMPTY_MESSAGES[activeRole].body}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border-default overflow-hidden shadow-elev-1">
          <div className="divide-y divide-border-default bg-surface-0">
            {filteredTrades.map((trade) => (
              <Link
                key={trade.id}
                href={`/trades/${trade.id}`}
                className="grid grid-cols-5 gap-4 px-4 py-4 hover:bg-surface-1"
              >
                <span className="text-sm font-medium">#{trade.id}</span>
                <span className="text-sm">{trade.buyerAddress.slice(0, 6)}…</span>
                <span className="text-sm">{trade.sellerAddress.slice(0, 6)}…</span>
                <TradeStatusBadge status={trade.status} />
                <span className="text-sm text-text-secondary">
                  {formatLocalizedDate(trade.createdAt)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <NavButton
            disabled={page <= 1}
            onClick={() => {
              const nextPage = page - 1;
              setPage(nextPage);
              updateQuery({ page: nextPage });
            }}
          >
            Previous
          </NavButton>
          <span className="text-sm text-text-secondary">
            Page {page} of {totalPages}
          </span>
          <NavButton
            disabled={page >= totalPages}
            onClick={() => {
              const nextPage = page + 1;
              setPage(nextPage);
              updateQuery({ page: nextPage });
            }}
          >
            Next
          </NavButton>
        </div>
      )}
    </div>
  );
}

export default function TradesPage() {
  return (
    <Suspense fallback={<TradesTableSkeleton />}>
      <TradesPageContent />
    </Suspense>
  );
}
