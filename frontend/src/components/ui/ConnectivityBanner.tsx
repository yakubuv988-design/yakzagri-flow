"use client";
import { t as translateCopy } from "@/lib/i18n";


import { useCallback, useEffect, useRef, useState } from "react";
import { useOffline } from "@/hooks/useOffline";
import { useOfflineQueueStore, type QueuedAction } from "@/stores/offlineQueueStore";
import { useToast } from "@/hooks/useToast";
import { request } from "@/lib/api/client";
import { useAuth } from "@/hooks/useAuth";
import { submitTradeCreation } from "@/lib/trades/submitTradeCreation";
import { SYNC_TRADE_QUEUE_EVENT } from "@/lib/register-sw";
import type { CreateTradeRequest } from "@/lib/api";

function describeQueuedAction(action: QueuedAction): string {
  if (action.type === "create-trade") {
    return "Create trade";
  }
  return `${action.method} ${action.endpoint}`;
}

export function ConnectivityBanner() {
  const { isOffline, wasOffline, retryOnline } = useOffline();
  const queue = useOfflineQueueStore((s) => s.queue);
  const dequeue = useOfflineQueueStore((s) => s.dequeue);
  const replay = useOfflineQueueStore((s) => s.replay);
  const setOnline = useOfflineQueueStore((s) => s.setOnline);
  const { token } = useAuth();
  const { addToast, addToastWithCorrelation } = useToast();
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const isReplayingRef = useRef(false);

  // Runs one queued action against the API. Shared by the reconnect replay,
  // the manual Retry All button and background sync (#424, #425).
  const executeQueuedAction = useCallback(async (action: QueuedAction) => {
    if (action.type === "create-trade") {
      if (!token) {
        throw new Error("Authenticate your wallet before syncing this trade.");
      }
      await submitTradeCreation(token, action.body as CreateTradeRequest, {
        idempotencyKey: action.idempotencyKey,
        correlationId: action.correlationId,
      });
      return;
    }

    // Reuse same idempotency key — backend #3 honors key reuse → duplicate-send prevented
    await request(action.endpoint, {
      method: action.method,
      body: action.body ? JSON.stringify(action.body) : undefined,
      headers: {
        "Idempotency-Key": action.idempotencyKey,
        "X-Correlation-Id": action.correlationId,
      },
    });
  }, [token]);

  const retryAll = useCallback(async () => {
    if (isReplayingRef.current) return;
    isReplayingRef.current = true;
    setRetrying(true);
    try {
      const { succeeded, failed } = await replay(executeQueuedAction);
      if (failed.length === 0) {
        addToast({ type: "success", title: "Synced", message: `${succeeded.length} queued action(s) completed.` });
      } else {
        addToast({ type: "warning", title: "Partial sync", message: `${succeeded.length} sent, ${failed.length} failed — will retry.` });
      }
    } finally {
      isReplayingRef.current = false;
      setRetrying(false);
    }
  }, [replay, executeQueuedAction, addToast]);

  // Background Sync or the online fallback asks an open page to flush the queue (#424).
  useEffect(() => {
    const onSyncRequest = () => {
      if (!isOffline && queue.length > 0) void retryAll();
    };
    window.addEventListener(SYNC_TRADE_QUEUE_EVENT, onSyncRequest);
    return () => window.removeEventListener(SYNC_TRADE_QUEUE_EVENT, onSyncRequest);
  }, [isOffline, queue.length, retryAll]);

  // Sync online state to queue store
  useEffect(() => {
    setOnline(!isOffline);
  }, [isOffline, setOnline]);

  // Replay on reconnect with conflict handling via idempotency keys
  useEffect(() => {
    if (!isOffline && wasOffline && queue.length > 0 && !isReplayingRef.current) {
      isReplayingRef.current = true;
      const correlationId = `replay-${Date.now()}`;
      addToastWithCorrelation({
        type: "info",
        title: "Reconnected",
        message: `Replay ${queue.length} queued action(s)…`,
        correlationId,
        duration: 0,
      });

      void replay(executeQueuedAction)
        .then(({ succeeded, failed, expired }) => {
          if (expired.length > 0) {
            addToast({
              type: "warning",
              title: "Expired actions dropped",
              message: `${expired.length} queued action(s) older than 24 hours were not sent to protect funds.`,
            });
          }
          if (failed.length === 0) {
            addToast({ type: "success", title: "Synced", message: `${succeeded.length} queued action(s) completed.` });
          } else {
            addToast({ type: "warning", title: "Partial sync", message: `${succeeded.length} sent, ${failed.length} failed — will retry.` });
          }
          void retryOnline();
        })
        .finally(() => {
          isReplayingRef.current = false;
        });
    }
  }, [isOffline, wasOffline, queue.length, replay, retryOnline, addToast, addToastWithCorrelation, executeQueuedAction]);

  // Escape-key dismissal for the inspector
  useEffect(() => {
    if (!inspectorOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setInspectorOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectorOpen]);

  const inspector = inspectorOpen && queue.length > 0 ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Offline Queue Inspector"
      className="fixed top-10 right-4 z-[101] w-full max-w-md rounded-lg border border-border-default bg-bg-elevated p-4 shadow-xl text-left"
    >
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-text-primary">
          Queued Offline Actions ({queue.length})
        </h2>
        <button
          type="button"
          onClick={() => void retryAll()}
          disabled={retrying}
          className="ml-auto mr-3 text-xs font-medium text-gold hover:underline disabled:opacity-50"
        >
          {retrying ? "Retrying…" : "Retry All"}
        </button>
        <button
          type="button"
          onClick={() => setInspectorOpen(false)}
          className="text-xs text-text-muted hover:text-text-primary"
        >
          Close
        </button>
      </div>
      <ul className="space-y-2 max-h-60 overflow-y-auto">
        {queue.map((action) => (
          <li
            key={action.id}
            className="flex items-center justify-between gap-2 rounded border border-border-default bg-bg-secondary px-3 py-2 text-xs"
          >
            <div className="min-w-0 flex-1">
              <p className="font-medium text-text-primary truncate">{describeQueuedAction(action)}</p>
              <p className="text-text-muted truncate">
                Attempts: {action.attempts}
              </p>
            </div>
            <button
              type="button"
              onClick={() => dequeue(action.id)}
              className="text-xs text-text-muted hover:text-text-primary"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  ) : null;

  // Accurate banner states during transition windows
  if (isOffline) {
    return (
      <>
        <div role="status" aria-live="polite" className="fixed top-0 left-0 right-0 z-[100] bg-status-warning text-text-inverse px-4 py-2 text-sm text-center flex items-center justify-center gap-3">
          <span aria-hidden>●</span>
          <span>{translateCopy("ui.you_re_offline_actions_will_be_q_7c3cdb0")}</span>
          {queue.length > 0 && (
            <button
              type="button"
              onClick={() => setInspectorOpen((prev) => !prev)}
              aria-expanded={inspectorOpen}
              className="bg-white/20 hover:bg-white/30 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors"
            >
              {queue.length} {translateCopy("ui.pending_e225869")}
            </button>
          )}
          <button
            onClick={() => void retryOnline()}
            className="ml-2 underline hover:no-underline focus-visible:outline-2 focus-visible:outline-white rounded px-1"
            aria-label={translateCopy("ui.retry_connection_a351235")}
          >
            {translateCopy("common.retry")}
          </button>
        </div>

        {inspector}
      </>
    );
  }

  // Online: keep the inspector reachable whenever queued actions remain.
  if (queue.length > 0) {
    return (
      <>
        <div className="fixed top-0 left-0 right-0 z-[100] flex justify-end px-4 py-2 pointer-events-none">
          <button
            type="button"
            onClick={() => setInspectorOpen((prev) => !prev)}
            aria-expanded={inspectorOpen}
            className="pointer-events-auto rounded-full bg-bg-elevated border border-border-default px-2.5 py-0.5 text-xs font-semibold text-text-primary shadow"
          >
            {queue.length} {translateCopy("ui.pending_e225869")}
          </button>
        </div>
        {inspector}
      </>
    );
  }

  return null;
}
