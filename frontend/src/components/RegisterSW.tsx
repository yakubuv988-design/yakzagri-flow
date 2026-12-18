import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  activateWaitingWorker,
  registerServiceWorker,
  SW_UPDATE_AVAILABLE_EVENT,
} from "../lib/register-sw";
import { trackEvent } from "../lib/analytics";

const DISMISS_KEY = "amana:pwa-install-dismissed-until";
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

function isDismissed(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const until = Number(raw);
    return Number.isFinite(until) && Date.now() < until;
  } catch {
    return false;
  }
}

function persistDismissal(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_COOLDOWN_MS));
  } catch {
    // Privacy mode or storage unavailable; dismissal stays in-memory only.
  }
}

export default function RegisterSW() {
  const { t } = useTranslation();
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => isDismissed());

  useEffect(() => {
    registerServiceWorker((waiting) => setWaitingWorker(waiting));

    const handleUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ waiting?: ServiceWorker }>).detail;
      if (detail?.waiting) {
        setWaitingWorker(detail.waiting);
      }
    };

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
      persistDismissal();
      trackEvent("pwa_installed");
    };

    window.addEventListener(SW_UPDATE_AVAILABLE_EVENT, handleUpdate);
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(SW_UPDATE_AVAILABLE_EVENT, handleUpdate);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // Ignore prompt errors.
    }
    setDeferredPrompt(null);
  };

  const handleLater = () => {
    persistDismissal();
    setDismissed(true);
  };

  if (waitingWorker) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg bg-slate-900 px-4 py-3 text-sm text-white shadow-lg"
      >
        <span>{t("pwa.updateAvailable", "A new version is available.")}</span>
        <button
          type="button"
          onClick={() => {
            activateWaitingWorker(waitingWorker);
            setWaitingWorker(null);
          }}
          className="min-h-[44px] rounded bg-emerald-500 px-3 py-1 font-medium text-slate-900 hover:bg-emerald-400"
        >
          {t("pwa.refreshNow", "Refresh now")}
        </button>
      </div>
    );
  }

  if (!deferredPrompt || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-lg bg-surface-2 px-4 py-3 text-sm text-text-inverse shadow-lg"
    >
      <span>{t("pwa.installPrompt", "Install Amana on your device")}</span>
      <button
        type="button"
        onClick={handleLater}
        className="min-h-[44px] rounded px-3 py-1 font-medium text-text-inverse hover:bg-surface-2"
      >
        {t("pwa.later", "Later")}
      </button>
      <button
        type="button"
        onClick={handleInstall}
        className="min-h-[44px] rounded bg-emerald-500 px-3 py-1 font-medium text-slate-900 hover:bg-emerald-400"
      >
        {t("pwa.install", "Install")}
      </button>
    </div>
  );
}
