"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TruncatedKey } from "@/components/ui/TruncatedKey";
import { filterStreams, STREAM_FILTER_STATUSES, type StreamFilterStatus } from "@/lib/api/adminStreamFilters";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { api, ApiError, AdminStreamSummary } from "@/lib/api";
import { isForbiddenError } from "@/lib/errorHandler";
import { trackAdminEvent } from "@/lib/analytics";
import { ErrorState } from "@/components/ui/ErrorState";
import { ForbiddenState } from "@/components/ui/ForbiddenState";
import { SkeletonList } from "@/components/ui/SkeletonList";
import { Button } from "@/components/ui/Button";
import { StreamClawbackForm } from "@/components/admin/StreamClawbackForm";
import { VirtualizedList } from "@/components/ui/VirtualizedList";
import { computeStreamHealth } from "@/lib/api/adminStreams";

const PAGE_SIZE = 20;
const STREAM_ROW_HEIGHT = 200;
import { STREAM_HEALTH_TOKENS, STREAM_STATUS_TOKENS } from "@/lib/streams/statusTokens";
import {
  computeStreamHealth,
  formatEstimatedDepletion,
  type StreamHealthStatus,
} from "@/lib/api/adminStreams";

const PAGE_SIZE = 20;
const STREAM_ROW_HEIGHT = 200;
const HEALTH_BADGE_LABELS: Record<StreamHealthStatus, string> = {
  Streaming: "Streaming",
  "Near Depletion": "Near Depletion <10%",
  Completed: "Completed",
  Paused: "Paused",
};

export default function AdminStreamsPage() {
  const { token, isAuthenticated } = useAuth();
  const isAdmin = useIsAdmin();

  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const startDate = searchParams?.get("start") ?? "";
  const endDate = searchParams?.get("end") ?? "";
  const selectedStatuses = useMemo(
    () => (searchParams?.get("status")?.split(",").filter(Boolean) ?? []) as StreamFilterStatus[],
    [searchParams],
  );

  const [streams, setStreams] = useState<AdminStreamSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);

  const updateFilters = (next: { start?: string; end?: string; status?: string[] }) => {
    const qs = new URLSearchParams(searchParams?.toString() ?? "");
    const set = (k: string, v: string) => (v ? qs.set(k, v) : qs.delete(k));
    if (next.start !== undefined) set("start", next.start);
    if (next.end !== undefined) set("end", next.end);
    if (next.status !== undefined) set("status", next.status.join(","));
    setPage(1);
    router.replace(`${pathname}${qs.toString() ? `?${qs}` : ""}`);
  };

  const clearFilters = () => {
    const qs = new URLSearchParams(searchParams?.toString() ?? "");
    qs.delete("start");
    qs.delete("end");
    qs.delete("status");
    setPage(1);
    router.replace(`${pathname}${qs.toString() ? `?${qs}` : ""}`);
  };

  const hasActiveFilters = Boolean(startDate || endDate || selectedStatuses.length > 0);
  const dateRangeInvalid = Boolean(startDate && endDate && endDate < startDate);

  const fetchStreams = useCallback(async () => {
    if (!isAuthenticated || !token || !isAdmin) {
      setLoading(false);
      return;
    }

    if (dateRangeInvalid) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);

    try {
      const response = await api.adminStreams.list(token, {
        page,
        limit: PAGE_SIZE,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        statuses: selectedStatuses.length > 0 ? selectedStatuses : undefined,
      });
      setStreams(response.items);
      setTotalPages(response.pagination.totalPages);
      trackAdminEvent("admin_streams_page_view", "success", { page });
    } catch (err) {
      if (err instanceof ApiError && isForbiddenError(err)) {
        setForbidden(true);
        trackAdminEvent("admin_streams_page_view", "failed", { reason: "forbidden" });
      } else {
        const errorMessage =
          err instanceof Error ? err.message : "Unable to reach the server. Check your connection and try again.";
        setError(errorMessage);
        trackAdminEvent("admin_streams_page_view", "failed", { reason: "error" });
      }
    } finally {
      setLoading(false);
    }
  }, [token, isAuthenticated, isAdmin, page, startDate, endDate, selectedStatuses, dateRangeInvalid]);

  useEffect(() => {
    trackAdminEvent("admin_streams_page_view", "viewed");
  }, []);

  useEffect(() => {
    fetchStreams();
  }, [fetchStreams]);

  const filtered = useMemo(
    () => filterStreams(streams, { startDate, endDate, statuses: selectedStatuses }),
    [streams, startDate, endDate, selectedStatuses],
  );

  if (!isAdmin) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-streams-page">
        <ForbiddenState />
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className="px-6 py-8 max-w-6xl mx-auto"
        data-testid="admin-streams-page"
        role="status"
        aria-busy="true"
        aria-label="Loading stream administration table"
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-3xl font-bold text-text-primary">{translateCopy("ui.stream_admin_eeae618")}</h2>
        </div>
        <SkeletonList rows={PAGE_SIZE} />
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-streams-page">
        <ForbiddenState />
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-streams-page">
        <ErrorState
          variant="card"
          title={translateCopy("ui.couldn_t_load_streams_a4e5f76")}
          message={error}
          onRetry={fetchStreams}
        />
      </div>
    );
  }

  return (
    <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-streams-page">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold text-text-primary">{translateCopy("ui.stream_admin_eeae618")}</h1>
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-4" data-testid="admin-stream-filters">
        <label className="text-sm text-text-secondary">
          Start date
          <input
            type="date"
            value={startDate}
            onChange={(e) => updateFilters({ start: e.target.value })}
            className="ml-2 rounded border border-border-default bg-bg-elevated px-2 py-1"
          />
        </label>
        <label className="text-sm text-text-secondary">
          End date
          <input
            type="date"
            value={endDate}
            onChange={(e) => updateFilters({ end: e.target.value })}
            className="ml-2 rounded border border-border-default bg-bg-elevated px-2 py-1"
          />
        </label>
        <fieldset className="flex gap-3 text-sm text-text-secondary">
          <legend className="sr-only">Status</legend>
          {STREAM_FILTER_STATUSES.map(({ value, label }) => (
            <label key={value} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={selectedStatuses.includes(value)}
                onChange={(e) =>
                  updateFilters({
                    status: e.target.checked
                      ? [...selectedStatuses, value]
                      : selectedStatuses.filter((x) => x !== value),
                  })
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
        {hasActiveFilters && (
          <Button variant="secondary" size="sm" onClick={clearFilters} data-testid="admin-stream-clear-filters">
            Clear filters
          </Button>
        )}
        <p className="ml-auto text-sm text-text-primary" data-testid="admin-stream-summary">
          {filtered.count} streams · total volume {filtered.totalVolume}
        </p>
      </div>

      {dateRangeInvalid && (
        <p className="mb-4 text-sm text-status-error" role="alert" data-testid="admin-stream-date-error">
          End date must be on or after start date.
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-default">
        <VirtualizedList
          items={filtered.items}
          rowHeight={STREAM_ROW_HEIGHT}
          maxHeight={Math.min(filtered.items.length * STREAM_ROW_HEIGHT, 600)}
          keyExtractor={(stream) => stream.streamId}
          isEmpty={filtered.items.length === 0}
          emptyState={
            <div className="text-center py-12 text-text-secondary">{translateCopy("ui.no_streams_to_display_91bc4d9")}</div>
          }
          render

/* … truncated 5971 chars — edit only what you need near the top … */
