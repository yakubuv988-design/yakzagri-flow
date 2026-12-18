"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useAdmin } from "@/hooks/useAdmin";
import { api, ApiError, type AdminStreamSummary } from "@/lib/api";
import { Breadcrumbs, EmptyState, ErrorState, SkeletonList } from "@/components/ui";
import { TruncatedKey } from "@/components/ui/TruncatedKey";
import { STREAM_STATUS_TOKENS } from "@/lib/streams/statusTokens";

type StreamFilter = "all" | "active" | "completed" | "clawed_back";

const FILTER_TABS: { value: StreamFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "clawed_back", label: "Clawed Back" },
];

export default function StreamsPage() {
  const router = useRouter();
  const { token, isAuthenticated, isLoading: authLoading } = useAuth();
  const { canAccessAdmin } = useAdmin();
  const [streams, setStreams] = useState<AdminStreamSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<StreamFilter>("all");
  const [lookupId, setLookupId] = useState("");

  const fetchStreams = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = canAccessAdmin
        ? await api.adminStreams.list(token, { page, limit: 20 })
        : await api.streams.list(token, { page, limit: 20 });
      setStreams(response.items);
      setTotalPages(response.pagination.totalPages);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load streams. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [token, canAccessAdmin, page]);

  useEffect(() => {
    if (authLoading) return;
    if (isAuthenticated) {
      queueMicrotask(() => void fetchStreams());
    } else {
      queueMicrotask(() => setLoading(false));
    }
  }, [authLoading, isAuthenticated, fetchStreams]);

  const filteredStreams = useMemo(() => {
    if (filter === "all") return streams;
    return streams.filter((stream) => stream.status.toLowerCase() === filter);
  }, [streams, filter]);

  const handleLookup = (event: React.FormEvent) => {
    event.preventDefault();
    const id = lookupId.trim();
    if (!id) return;
    router.push(`/streams/${encodeURIComponent(id)}`);
  };

  const breadcrumbItems = [
    { label: "Home", path: "/" },
    { label: "Streams" },
  ];

  return (
    <section className="min-h-full bg-bg-primary px-6 py-8 lg:px-10">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Breadcrumb */}
        <Breadcrumbs items={breadcrumbItems} />

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-text-primary">{translateCopy("ui.vested_token_streams_dc596f5")}</h1>
            <p className="mt-0.5 text-xs text-text-secondary">
              {translateCopy("ui.view_and_manage_your_vested_toke_6d8d645")}
            </p>
          </div>
          {canAccessAdmin && (
            <Link
              href="/admin/streams"
              className="rounded-lg border border-border-default bg-bg-elevated px-4 py-2 text-sm font-medium text-text-secondary hover:border-border-hover hover:bg-card hover:text-text-primary transition-colors"
            >
              View Stream Ledger
            </Link>
          )}
        </div>

        <StreamSolvencyForm />

        {!isAuthenticated && !authLoading ? (
          <EmptyState
            title="Sign in to view your streams"
            description="Connect your wallet to see your active and completed token streams."
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setFilter(tab.value)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                      filter === tab.value
                        ? "border-border-hover bg-bg-elevated text-text-primary"
                        : "border-border-default text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <form onSubmit={handleLookup} className="flex items-center gap-2">
                <input
                  type="text"
                  value={lookupId}
                  onChange={(event) => setLookupId(event.target.value)}
                  placeholder="Jump to stream ID"
                  className="w-56 rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-sm text-text-primary placeholder:text-text-muted focus:border-border-hover focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-border-default bg-bg-elevated px-3 py-1.5 text-sm font-medium text-text-secondary hover:border-border-hover hover:bg-card hover:text-text-primary transition-colors"
                >
                  Go
                </button>
              </form>
            </div>

            {loading ? (
              <SkeletonList rows={5} />
            ) : error ? (
              <ErrorState message={error} onRetry={() => void fetchStreams()} />
            ) : filteredStreams.length === 0 ? (
              <EmptyState
                title="No streams found"
                description={
                  filter === "all"
                    ? "You do not have any token streams yet."
                    : "No streams match the selected status."
                }
              />
            ) : (
              <>
                <div className="overflow-hidden rounded-lg border border-border-default bg-card">
                  <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_auto] gap-4 border-b border-border-default px-5 py-3 text-xs font-semibold uppercase text-text-muted">
                    <span>{translateCopy("ui.stream_column")}</span><span>{translateCopy("ui.vesting_progress_column")}</span><span>{translateCopy("ui.status_column")}</span>
                  </div>
                  {filteredStreams.map((stream) => {
                    const total = Number(stream.totalVested);
                    const claimed = Number(stream.claimed);
                    const progress = total > 0 ? Math.min(100, Math.round((claimed / total) * 100)) : 0;
                    return (
                      <Link
                        key={stream.streamId}
                        href={`/streams/${encodeURIComponent(stream.streamId)}`}
                        className="grid grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_auto] items-center gap-4 border-b border-border-default px-5 py-4 last:border-b-0 hover:bg-bg-elevated"
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-mono text-sm text-text-primary">{stream.streamId}</span>
                          <span className="mt-1 block truncate text-xs text-text-muted">{translateCopy("ui.stream_recipient", { recipient: "" })}<TruncatedKey value={stream.recipient} /></span>
                        </span>
                        <span>
                          <span className="block text-sm text-text-primary">{translateCopy("ui.stream_progress_claimed", { progress })}</span>
                          <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-bg-elevated">
                            <span className="block h-full bg-status-success" style={{ width: `${progress}%` }} />
                          </span>
                        </span>
                        <span className={`rounded-full border px-2.5 py-1 text-xs ${STREAM_STATUS_TOKENS[stream.status]}`}>
                          {stream.status}
                        </span>
                      </Link>
                    );
                  })}
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-4 text-sm text-text-secondary">
                    <button onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="rounded-md border border-border-default px-3 py-1.5 disabled:opacity-50">{translateCopy("ui.previous_50f9428")}</button>
                    <span>{translateCopy("ui.page_pagination_label", { page, totalPages })}</span>
                    <button onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages} className="rounded-md border border-border-default px-3 py-1.5 disabled:opacity-50">{translateCopy("ui.next_bc98198")}</button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
