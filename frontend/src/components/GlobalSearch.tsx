"use client";
import { t as translateCopy } from "@/lib/i18n";

import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api, type SearchResultItem } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { nextTrapTarget } from "@/lib/a11y/focusTrap";

interface GroupedResults {
  trades: SearchResultItem[];
  users: SearchResultItem[];
  contracts: SearchResultItem[];
  disputes: SearchResultItem[];
}

const EMPTY_RESULTS: GroupedResults = { trades: [], users: [], contracts: [], disputes: [] };

const CATEGORY_LABELS: Record<keyof GroupedResults, string> = {
  trades: "Trades",
  users: "Users",
  contracts: "Contracts",
  disputes: "Disputes",
};

/** Id of the listbox popup the combobox controls. */
const RESULTS_LISTBOX_ID = "global-search-results";
/** Id of the "type to search" hint that describes the empty combobox. */
const SEARCH_HINT_ID = "global-search-hint";
/** How many rows a PageUp/PageDown jump moves through the result list. */
const PAGE_JUMP = 10;
/** localStorage key for persisting recent searches. */
const RECENT_SEARCHES_KEY = "amana:recent-searches";
/** Legacy localStorage key for recent searches, migrated on first read. */
const LEGACY_RECENT_SEARCHES_KEY = "eziagric:recentSearches";
/** Maximum number of recent searches to persist. */
const MAX_RECENT_SEARCHES = 5;

type Scope = "all" | "trades" | "streams" | "disputes";

interface ScopePill {
  scope: Scope;
  labelKey:
    | "ui.filter_all_c2a9b30"
    | "ui.filter_trades_8e3f1d4"
    | "ui.filter_streams_5b7c2e8"
    | "ui.filter_disputes_9d4a6f1";
}

const SCOPE_PILLS: ScopePill[] = [
  { scope: "all", labelKey: "ui.filter_all_c2a9b30" },
  { scope: "trades", labelKey: "ui.filter_trades_8e3f1d4" },
  { scope: "streams", labelKey: "ui.filter_streams_5b7c2e8" },
  { scope: "disputes", labelKey: "ui.filter_disputes_9d4a6f1" },
];

// ── Recent-searches helpers ──────────────────────────────────────────────────

function parseRecentSearches(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed.filter(
          (query): query is string => typeof query === "string" && query.trim().length > 0,
        ),
      ),
    ).slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (raw) return parseRecentSearches(raw);
    // One-time migration from the legacy key.
    const legacyRaw = localStorage.getItem(LEGACY_RECENT_SEARCHES_KEY);
    if (!legacyRaw) return [];
    const migrated = parseRecentSearches(legacyRaw);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(migrated));
    localStorage.removeItem(LEGACY_RECENT_SEARCHES_KEY);
    return migrated;
  } catch {
    return [];
  }
}

function saveRecentSearch(query: string): void {
  try {
    const existing = loadRecentSearches();
    const deduped = [query, ...existing.filter((q) => q !== query)].slice(
      0,
      MAX_RECENT_SEARCHES,
    );
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(deduped));
  } catch {
    // localStorage may be unavailable (e.g. SSR, privacy mode)
  }
}

function clearRecentSearches(): void {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
    localStorage.removeItem(LEGACY_RECENT_SEARCHES_KEY);
  } catch {
    // ignore
  }
}

// ── Component ────────────────────────────────────────────────────────────────

interface GlobalSearchProps {
  /** Called when the overlay is dismissed without a selection */
  onClose?: () => void;
}

export function GlobalSearch({ onClose }: GlobalSearchProps) {
  const router = useRouter();
  const { token } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GroupedResults>(EMPTY_RESULTS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [scope, setScope] = useState<Scope>("all");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // ── Scope → category mapping ───────────────────────────────────────────────

  /**
   * Maps the active scope to the GroupedResults keys that should be visible.
   * `streams` maps to `contracts` because the API uses "contracts" internally.
   */
  function scopeToCategories(s: Scope): Array<keyof GroupedResults> {
    switch (s) {
      case "trades":
        return ["trades"];
      case "streams":
        return ["contracts"];
      case "disputes":
        return ["disputes"];
      case "all":
      default:
        return ["trades", "users", "contracts", "disputes"];
    }
  }

  const visibleCategories = scopeToCategories(scope);

  const allItems = [
    ...(visibleCategories.includes("trades")
      ? results.trades.map((r) => ({ ...r, category: "trades" as const }))
      : []),
    ...(visibleCategories.includes("users")
      ? results.users.map((r) => ({ ...r, category: "users" as const }))
      : []),
    ...(visibleCategories.includes("contracts")
      ? results.contracts.map((r) => ({ ...r, category: "contracts" as const }))
      : []),
    ...(visibleCategories.includes("disputes")
      ? results.disputes.map((r) => ({ ...r, category: "disputes" as const }))
      : []),
  ];

  const hasResults = allItems.length > 0;

  const hasAnyResults =
    results.trades.length > 0 ||
    results.users.length > 0 ||
    results.contracts.length > 0 ||
    results.disputes.length > 0;

  // ── Open / close ──────────────────────────────────────────────────────────

  const open = useCallback(() => {
    setIsOpen(true);
    setQuery("");
    setResults(EMPTY_RESULTS);
    setError(null);
    setActiveIndex(-1);
    setScope("all");
    setRecentSearches(loadRecentSearches());
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const close = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsOpen(false);
    setQuery("");
    setResults(EMPTY_RESULTS);
    setActiveIndex(-1);
    setScope("all");
    onClose?.();
  }, [onClose]);

  // ── Focus return ──────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isOpen && wasOpenRef.current) {
      triggerRef.current?.focus();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  // ── Cmd+K / Ctrl+K / Escape ───────────────────────────────────────────────

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (isOpen) {
          close();
        } else {
          open();
        }
      }
      if (e.key === "Escape" && isOpen) {
        close();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, open, close]);

  // ── Debounced search ──────────────────────────────────────────────────────

  useEffect(() => {
    if (!isOpen) return;

    if (!query.trim()) {
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);

    debounceRef.current = setTimeout(async () => {
      if (!token) {
        setError("Please sign in to search");
        return;
      }

      // Abort any previous in-flight request before starting a new one.
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const data = await api.search.query(token, query.trim(), controller.signal);
        if (controller.signal.aborted) return;
        setResults(data);
        setActiveIndex(-1);
        // Persist successful searches (non-empty API call that resolved)
        saveRecentSearch(query.trim());
        setRecentSearches(loadRecentSearches());
      } catch {
        if (controller.signal.aborted) return;
        setError("Search failed. Please try again.");
        setResults(EMPTY_RESULTS);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [query, isOpen, token]);

  // ── Scroll active option into view ────────────────────────────────────────

  useEffect(() => {
    if (!isOpen) return;
    if (activeIndex < 0) return;
    const active = document.getElementById(`search-result-${activeIndex}`);
    active?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, isOpen]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleSelect(item: SearchResultItem & { category: keyof GroupedResults }) {
    if (item.category === "disputes") {
      const id = item.id;
      router.push(`/mediator/disputes/${id}`);
    } else if (item.category === "trades") {
      router.push(`/trades/${item.id}`);
    } else if (item.category === "contracts") {
      router.push(`/contracts/${item.id}`);
    } else if (item.category === "users") {
      router.push(`/users/${item.id}`);
    }
    close();
  }

  // ── Render ────────────────────────────────────────────────────────────────

  if (!isOpen) {
    return (
      <button
        ref={triggerRef}
        type="button"
        onClick={open}
        aria-label={translateCopy("ui.search_placeholder_1a2b3c4")}
        className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm"
      >
        {translateCopy("ui.search_placeholder_1a2b3c4")}
      </button>
    );
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={translateCopy("ui.search_placeholder_1a2b3c4")}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24"
    >
      <div className="w-full max-w-xl rounded-lg bg-white shadow-xl">
        <div className="flex items-center gap-2 border-b p-3">
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={hasResults}
            aria-controls={RESULTS_LISTBOX_ID}
            aria-describedby={query.trim() ? undefined : SEARCH_HINT_ID}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={translateCopy("ui.search_placeholder_1a2b3c4")}
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <button type="button" onClick={close} aria-label="Close search">
            ×
          </button>
        </div>

        <div className="flex gap-2 border-b p-2">
          {SCOPE_PILLS.map((pill) => (
            <button
              key={pill.scope}
              type="button"
              onClick={() => setScope(pill.scope)}
              aria-pressed={scope === pill.scope}
              className={`rounded-full px-3 py-1 text-xs ${
                scope === pill.scope ? "bg-black text-white" : "bg-gray-100"
              }`}
            >
              {translateCopy(pill.labelKey)}
            </button>
          ))}
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {!query.trim() && (
            <p id={SEARCH_HINT_ID} className="p-2 text-sm text-gray-500">
              {translateCopy("ui.search_placeholder_1a2b3c4")}
            </p>
          )}

          {loading && <p className="p-2 text-sm text-gray-500">Searching…</p>}
          {error && <p className="p-2 text-sm text-red-600">{error}</p>}

          {!loading && !error && query.trim() && !hasResults && (
            <p className="p-2 text-sm text-gray-500">No results found.</p>
          )}

          {hasResults && (
            <ul id={RESULTS_LISTBOX_ID} role="listbox">
              {allItems.map((item, index) => (
                <li
                  key={`${item.category}-${item.id}`}
                  id={`search-result-${index}`}
                  role="option"
                  aria-selected={activeIndex === index}
                  onClick={() => handleSelect(item)}
                  className={`cursor-pointer rounded px-2 py-1.5 text-sm ${
                    activeIndex === index ? "bg-gray-100" : ""
                  }`}
                >
                  <span className="mr-2 text-xs text-gray-400">
                    {CATEGORY_LABELS[item.category]}
                  </span>
                  {item.title ?? item.name ?? item.id}
                </li>
              ))}
            </ul>
          )}
        </div>

        {recentSearches.length > 0 && !query.trim() && (
          <div className="border-t p-2">
            <p className="mb-1 text-xs text-gray-400">Recent</p>
            <div className="flex flex-wrap gap-1">
              {recentSearches.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuery(q)}
                  className="rounded bg-gray-100 px-2 py-0.5 text-xs"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export { clearRecentSearches, RECENT_SEARCHES_KEY };
