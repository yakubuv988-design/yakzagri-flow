"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { api, ApiError, AdminAuditEntry } from "@/lib/api";
import { isForbiddenError } from "@/lib/errorHandler";
import { trackAdminEvent } from "@/lib/analytics";
import { generateBreadcrumbs } from "@/lib/breadcrumbs";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ErrorState } from "@/components/ui/ErrorState";
import { ForbiddenState } from "@/components/ui/ForbiddenState";
import { SkeletonList } from "@/components/ui/SkeletonList";
import { Button } from "@/components/ui/Button";
import { VirtualizedList } from "@/components/ui/VirtualizedList";
import { formatDateTime } from "@/lib/i18n/format";
import { tradesToCsv, downloadFile } from "@/lib/exportTrades";

const PAGE_SIZE = 20;
const AUDIT_ROW_HEIGHT = 120;
const VIRTUALIZE_THRESHOLD = 50;

const ACTION_CATEGORIES: { label: string; match: (action: string) => boolean }[] = [
  { label: "All", match: () => true },
  { label: "Clawback", match: (action) => action.toUpperCase().includes("CLAWBACK") },
  { label: "Mediator", match: (action) => action.toUpperCase().includes("MEDIATOR") },
  { label: "Fee Update", match: (action) => action.toUpperCase().includes("FEE") },
  { label: "Timelock", match: (action) => action.toUpperCase().includes("TIMELOCK") },
];

function formatTimestamp(dateString: string): string {
  return formatDateTime(dateString);
}

function formatAction(action: string): string {
  return action
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export default function AdminAuditHistoryPage() {
  const { token, isAuthenticated } = useAuth();
  const isAdmin = useIsAdmin();
  const pathname = usePathname();
  const breadcrumbs = generateBreadcrumbs(pathname ?? "/admin/audit");

  const [entries, setEntries] = useState<AdminAuditEntry[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);

  const [actorAddress, setActorAddress] = useState("");
  const [actionType, setActionType] = useState("");
  const [actionCategory, setActionCategory] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const actionTypes = useMemo(() => {
    const unique = new Set<string>();
    entries.forEach((entry) => unique.add(entry.action));
    return Array.from(unique).sort();
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const actorQuery = actorAddress.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`).getTime() : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`).getTime() : null;
    const category = ACTION_CATEGORIES.find((c) => c.label === actionCategory) ?? ACTION_CATEGORIES[0];

    return entries.filter((entry) => {
      if (!category.match(entry.action)) {
        return false;
      }
      if (actorQuery && !entry.actorAddress.toLowerCase().includes(actorQuery)) {
        return false;
      }
      if (actionType && entry.action !== actionType) {
        return false;
      }
      if (start !== null || end !== null) {
        const created = new Date(entry.createdAt).getTime();
        if (Number.isNaN(created)) {
          return false;
        }
        if (start !== null && created < start) {
          return false;
        }
        if (end !== null && created > end) {
          return false;
        }
      }
      return true;
    });
  }, [entries, actorAddress, actionType, actionCategory, startDate, endDate]);

  const activeFilterCount =
    (actorAddress.trim() ? 1 : 0) +
    (actionType ? 1 : 0) +
    (actionCategory !== "All" ? 1 : 0) +
    (startDate ? 1 : 0) +
    (endDate ? 1 : 0);

  const clearFilters = useCallback(() => {
    setActorAddress("");
    setActionType("");
    setActionCategory("All");
    setStartDate("");
    setEndDate("");
  }, []);

  const exportCsv = useCallback(() => {
    const csv = tradesToCsv(
      filteredEntries.map((entry) => ({
        id: entry.id,
        action: entry.action,
        actorAddress: entry.actorAddress,
        targetReference: entry.targetReference ?? "",
        note: entry.note ?? "",
        createdAt: entry.createdAt,
      })) as unknown as Parameters<typeof tradesToCsv>[0],
    );
    downloadFile(csv, "admin-audit-log.csv");
  }, [filteredEntries]);

  const fetchAuditHistory = useCallback(async () => {
    if (!isAuthenticated || !token || !isAdmin) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setForbidden(false);

    try {
      const response = await api.adminAudit.list(token, { page, limit: PAGE_SIZE });
      setEntries(response.items);
      setTotalPages(response.pagination.totalPages);
      trackAdminEvent("admin_audit_page_view", "success", { page });
    } catch (err) {
      if (err instanceof ApiError && isForbiddenError(err)) {
        setForbidden(true);
        trackAdminEvent("admin_audit_page_view", "failed", { reason: "forbidden" });
      } else {
        const errorMessage =
          err instanceof Error ? err.message : "Unable to reach the server. Check your connection and try again.";
        setError(errorMessage);
        trackAdminEvent("admin_audit_page_view", "failed", { reason: "error" });
      }
    } finally {
      setLoading(false);
    }
  }, [token, isAuthenticated, isAdmin, page]);

  useEffect(() => {
    trackAdminEvent("admin_audit_page_view", "viewed");
  }, []);

  useEffect(() => {
    fetchAuditHistory();
  }, [fetchAuditHistory]);

  if (!isAdmin) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-audit-page">
        <ForbiddenState />
      </div>
    );
  }

  if (loading) {
    return (
      <div
        className="px-6 py-8 max-w-6xl mx-auto"
        data-testid="admin-audit-page"
        role="status"
        aria-busy="true"
        aria-label="Loading admin action history table"
      >
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-3xl font-bold text-text-primary">{translateCopy("ui.admin_action_history_ca3d545")}</h2>
        </div>
        <SkeletonList rows={PAGE_SIZE} />
      </div>
    );
  }

  if (forbidden) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-audit-page">
        <ForbiddenState />
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-audit-page">
        <ErrorState
          variant="card"
          title={translateCopy("ui.couldn_t_load_admin_action_histo_2023376")}
          message={error}
          onRetry={fetchAuditHistory}
        />
      </div>
    );
  }

  const renderEntry = (entry: AdminAuditEntry) => (
    <div className="p-6 bg-bg-elevated rounded-lg border border-border-default mb-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <span className="text-lg font-semibold text-text-primary">
              {formatAction(entry.action)}
            </span>
          </div>
          <div className="text-sm text-text-secondary mb-1">
            {translateCopy("ui.admin_a537f08")}{" "}{entry.actorAddress}
          </div>
          {entry.targetReference && (
            <div className="text-sm text-text-secondary mb-1">
              {translateCopy("ui.reference_45c3dc1")}{" "}{entry.targetReference}
            </div>
          )}
          {entry.note && (
            <div className="text-sm text-text-secondary mb-1">{translateCopy("ui.note_83423c1")}{" "}{entry.note}</div>
          )}
        </div>
        <div className="text-sm text-text-secondary whitespace-nowrap">
          {formatTimestamp(entry.createdAt)}
        </div>
      </div>
    </div>
  );

  return (
    <div className="px-6 py-8 max-w-6xl mx-auto" data-testid="admin-audit-page">
      <Breadcrumbs items={breadcrumbs} />
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-3xl font-bold text-text-primary">{translateCopy("ui.admin_action_history_ca3d545")}</h2>
        <Button variant="secondary" onClick={exportCsv} disabled={filteredEntries.length === 0}>
          Export Audit CSV
        </Button>
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by action category">
        {ACTION_CATEGORIES.map((category) => (
          <button
            key={category.label}
            type="button"
            onClick={() => setActionCategory(category.label)}
            aria-pressed={actionCategory === category.label}
            className={`px-3 py-1 rounded-full text-sm border ${
              actionCategory === category.label
                ? "bg-accent-primary text-white border-accent-primary"
                : "bg-bg-elevated text-text-secondary border-border-default"
            }`}
          >
            {category.label}
          </button>
        ))}
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-4">
        <label className="flex flex-col text-sm text-text-secondary">
          Actor address
          <input
            type="text"
            value={actorAddress}
            onChange={(e) => setActorAddress(e.target.value)}
            className="mt-1 px-3 py-2 rounded border border-border-default bg-bg-elevated text-text-primary"
          />
        </label>
        <label className="flex flex-col text-sm text-text-secondary">
          Action type
          <select
            value={actionType}
            onChange={(e) => setActionType(e.target.value)}
            className="mt-1 px-3 py-2 rounded border border-border-default bg-bg-elevated text-text-primary"
          >
            <option value="">All actions</option>
            {actionTypes.map((type) => (
              <option key={type} value={type}>
                {formatAction(type)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col text-sm text-text-secondary">
          Start date
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="mt-1 px-3 py-2 rounded border border-border-default bg-bg-elevated text-text-primary"
          />
        </label>
        <label className="flex flex-col text-sm text-text-secondary">
          End date
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="mt-1 px-3 py-2 rounded border border-border-default bg-bg-elevated text-text-primary"
          />
        </label>
        {activeFilterCount > 0 && (
          <Button variant="ghost" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </div>

      {filteredEntries.length === 0 ? (
        <div className="p-8 text-center text-text-secondary" data-testid="admin-audit-empty">
          No audit entries match the current filters.
        </div>
      ) : filteredEntries.length > VIRTUALIZE_THRESHOLD ? (
        <VirtualizedList
          items={filteredEntries}
          itemHeight={AUDIT_ROW_HEIGHT}
          renderItem={renderEntry}
        />
      ) : (
        <div>{filteredEntries.map((entry) => <div key={entry.id}>{renderEntry(entry)}</div>)}</div>
      )}

      {totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4">
          <Button variant="secondary" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}>
            Previous
          </Button>
          <span className="text-sm text-text-secondary">
            Page {page} of {totalPages}
          </span>
          <Button variant="secondary" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
