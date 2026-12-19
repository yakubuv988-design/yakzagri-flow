"use client";
import { t as translateCopy } from "@/lib/i18n";


import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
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
  return (
    <Suspense
      fallback={
        <div
          className="px-6 py-8 max-w-6xl mx-auto"
          data-testid="admin-streams-page"
          role="status"
          aria-busy="true"
          aria-label="Loading stream administration table"
        >
          <SkeletonList rows={PAGE_SIZE} />
        </div>
      }
    >
      <AdminStreamsPageContent />
    </Suspense>
  );
}

function AdminStreamsPageContent() {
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

  const updateFilters = (next: { start?: string; end?: string; status?: string[] }) => {
    const qs = new URLSearchParams(searchParams?.toString() ?? "");
    const set = (k: string, v: string) => (v ? qs.set(k, v) : qs.delete(k));
    if (next.start !== undefined) set("start", next.start);
    if (next.end !== undefined) set("end", next.end);
    if (next.status !== undefined) set("status", next.status.join(","));
    router.replace(`${pathname}${qs.toString() ? `?${qs}` : ""}`);
  };

  const [streams, setStreams] = useState<AdminStreamSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);

  const fetchStreams = useCallback(async () => {
    if (!isAuthenticated || !token || !isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);

    try {
      const response = await api.adminStreams.list(token, { page, limit: PAGE_SIZE });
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
  }, [token, isAuthenticated, isAdmin, page]);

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
        <p className="ml-auto text-sm text-text-primary" data-testid="admin-stream-summary">
          {filtered.count} streams · total volume {filtered.totalVolume}
        </p>
      </div>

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
          renderItem={(stream) => {
            const isActionable = BigInt(stream.unclaimed || "0") > BigInt(0);
            const isOpen = activeStreamId === stream.streamId;
            const health = computeStreamHealth({
              totalVested: stream.claimed,
              unclaimed: stream.unclaimed,
              createdAt: stream.createdAt,
              updatedAt: stream.updatedAt,
              status: stream.status,
            });
            const healthData = health.status.toLowerCase().replace(" ", "-");
            const isNearDepletion = health.status === "Near Depletion";

            return (
              <div
                className="p-6 bg-bg-elevated rounded-lg border border-border-default mb-4 min-w-[640px]"
                data-testid={`stream-row-${stream.streamId}`}
                data-health={healthData}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-2">
                      <span className="font-mono text-sm text-text-primary">{stream.streamId}</span>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs uppercase tracking-wide ${
                          STREAM_STATUS_TOKENS[stream.status]
                        }`}
                      >
                        {stream.status}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs ${
                          STREAM_HEALTH_TOKENS[health.status]
                        }`}
                        data-health={healthData}
                      >
                        {HEALTH_BADGE_LABELS[health.status]}
                      </span>
                    </div>
                    <div className="text-sm text-text-secondary mb-1">
                      {translateCopy("ui.recipient_ec17b25")}{" "}<TruncatedKey value={stream.recipient} />
                    </div>
                    <div className="text-sm text-text-secondary">
                      {translateCopy("ui.remaining_vested_34f9f34")}{" "}<span className="font-mono text-text-primary">{stream.unclaimed}</span>
                      {" · "}
                      {translateCopy("ui.vesting_state_233c2e2")}{" "}{stream.vestingState}
                    </div>
                  </div>
                  <div
                    className="sticky right-0 bg-bg-elevated pl-4 shrink-0"
                    data-testid={`stream-actions-${stream.streamId}`}
                  >
                    {isActionable && token ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setActiveStreamId(isOpen ? null : stream.streamId)}
                      >
                        {isOpen ? "Cancel" : "Preview clawback"}
                      </Button>
                    ) : (
                      <span className="text-xs text-text-secondary">{translateCopy("ui.no_clawback_available_33fc8e7")}</span>
                    )}
                  </div>
                  <div className="mt-3" data-testid={`stream-progress-${stream.streamId}`}>
                    <div className="flex items-center justify-between text-xs text-text-secondary mb-1">
                      <span>{health.percentStreamed.toFixed(1)}% streamed</span>
                      <span>{health.percentRemaining.toFixed(1)}% remaining</span>
                    </div>
                    <div
                      className="h-2 w-full rounded-full bg-bg-subtle overflow-hidden"
                      role="progressbar"
                      aria-valuenow={Math.round(health.percentStreamed)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className={`h-full rounded-full ${
                          isNearDepletion ? "bg-status-warning" : "bg-status-success"
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, health.percentStreamed))}%` }}
                      />
                    </div>
                    <div className="mt-1 text-xs text-text-secondary">
                      {health.estimatedDepletionAt ? `Est. depletion ${new Date(health.estimatedDepletionAt).toLocaleDateString()}` : ""}
                      {formatEstimatedDepletion(health.estimatedDepletionAt)}
                    </div>
                  </div>
                </div>

                {isOpen && token && (
                  <div className="mt-4 pt-4 border-t border-border-default">
                    <StreamClawbackForm
                      token={token}
                      streamId={stream.streamId}
                      remainingVested={stream.unclaimed}
                    />
                  </div>
                )}
              </div>
            );
          }}
        />
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-8">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
          >
            {translateCopy("ui.previous_50f9428")}
          </Button>
          <span className="px-3 py-1 text-sm text-text-secondary">
            {translateCopy("ui.page_fb06270")}{" "}{page} {translateCopy("ui.of_de04fa0")}{" "}{totalPages}
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page === totalPages}
          >
            {translateCopy("ui.next_bc98198")}
          </Button>
        </div>
      )}
    </div>
  );
}
