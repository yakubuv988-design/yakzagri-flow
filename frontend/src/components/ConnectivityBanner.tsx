"use client";

import { useEffect, useState } from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

/**
 * ConnectivityBanner
 *
 * Displays a non-blocking banner when the browser reports that it is offline.
 * Automatically hides when connectivity is restored.
 */
export function ConnectivityBanner() {
  const t = useTranslations("connectivity");
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsOnline(navigator.onLine);
    }

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 shadow-lg dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="h-4 w-4" aria-hidden="true" />
        <span>{t("offline")}</span>
        <PendingBadge />
      </div>
    </div>
  );
}

/**
 * PendingBadge
 *
 * Small animated indicator shown while the app is offline and attempting to
 * reconnect. Respects prefers-reduced-motion by disabling the pulse animation.
 */
function PendingBadge() {
  const t = useTranslations("connectivity");

  return (
    <span
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2 py-0.5 text-xs text-amber-900 dark:bg-amber-800 dark:text-amber-100"
    >
      <RefreshCw
        className="h-3 w-3 animate-spin motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span className="sr-only">{t("reconnecting")}</span>
      <span aria-hidden="true">{t("reconnecting")}</span>
    </span>
  );
}
