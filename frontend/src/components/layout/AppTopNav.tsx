"use client";
import { t as translateCopy } from "@/lib/i18n";


import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { NavLink } from "@/components/ui/Navigation";
import { Badge } from "@/components/ui/Badge";
import { NetworkSyncIndicator } from "@/components/ui/NetworkSyncIndicator";
import { PendingBadge } from "@/components/ui/ConnectivityBanner";
import { GlobalSearch } from "@/components/GlobalSearch";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { PREFERENCES_CHANGED_EVENT, readPreferences } from "@/lib/preferences";
import { useNotificationStore } from "@/stores/notificationStore";

interface AppTopNavProps {
  onToggleSidebar?: () => void;
  isSidebarOpen?: boolean;
}

// #445 — include Trades so the canonical shell highlights the active route;
// this eliminates the need for a redundant page-level title that duplicated
// the navigation context.
const TOP_NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/trades", label: "Trades" },
  { href: "/assets", label: "Assets" },
  { href: "/vault", label: "Vault" },
];

// #445 — WCAG 2.5.5 requires a minimum 44x44px touch target. The icon stays
// visually proportional (w-5/w-4) while the interactive box expands to 44px.
const TOUCH_TARGET = "min-w-[44px] min-h-[44px]";

const NOTIFICATIONS_PANEL_ID = "app-top-nav-notifications-panel";

function formatRelativeTime(timestamp: string | number | Date): string {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs)) return "";
  const seconds = Math.max(0, Math.floor(diffMs / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString();
}

export function AppTopNav({
  onToggleSidebar,
  isSidebarOpen,
}: AppTopNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isAdmin = useIsAdmin();
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);

  const notifications = useNotificationStore((state) => state.notifications);
  const unreadCount = useNotificationStore((state) => state.unreadCount);
  const isLoading = useNotificationStore((state) => state.isLoading);
  const markRead = useNotificationStore((state) => state.markRead);
  const markAllRead = useNotificationStore((state) => state.markAllRead);

  useEffect(() => {
    const updateNotificationState = () => {
      setNotificationsEnabled(
        Object.values(readPreferences().notifications).some(Boolean),
      );
    };
    updateNotificationState();
    window.addEventListener(PREFERENCES_CHANGED_EVENT, updateNotificationState);
    window.addEventListener("storage", updateNotificationState);
    return () => {
      window.removeEventListener(PREFERENCES_CHANGED_EVENT, updateNotificationState);
      window.removeEventListener("storage", updateNotificationState);
    };
  }, []);

  useEffect(() => {
    if (!notificationsOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
      }
    };
    const handleClickOutside = (event: MouseEvent) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target as Node)
      ) {
        setNotificationsOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [notificationsOpen]);

  const handleToggleNotifications = () => {
    if (!notificationsEnabled) return;
    setNotificationsOpen((open) => !open);
    void useNotificationStore.getState().fetch();
  };

  return (
    <header className="h-14 bg-card border-b border-border-default flex items-center px-4 lg:px-6 gap-4 lg:gap-8 flex-shrink-0">
      {/* Mobile menu button */}
      <button
        type="button"
        onClick={onToggleSidebar}
        className={`lg:hidden ${TOUCH_TARGET} rounded-lg flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-elevated transition-all`}
        aria-label={isSidebarOpen ? "Close menu" : "Open menu"}
      >
        <svg className="w-5 h-5" viewBox="0 0 20 20" fill="currentColor">
          {isSidebarOpen ? (
            <path
              fillRule="evenodd"
              d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
              clipRule="evenodd"
            />
          ) : (
            <path
              fillRule="evenodd"
              d="M3 5a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 15a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z"
              clipRule="evenodd"
            />
          )}
        </svg>
      </button>

      {/* Logo */}
      <Link
        href="/"
        className={`text-gold font-bold text-lg tracking-tight flex-shrink-0 flex items-center ${TOUCH_TARGET}`}
      >
        {translateCopy("ui.amana_545d363")}
      </Link>

      {/* Nav links */}
      <nav className="flex items-center gap-1">
        {TOP_NAV.map((item) => {
          const isActive = pathname?.startsWith(item.href);
          return (
            <NavLink key={item.href} href={item.href} isActive={isActive}>
              {item.label}
            </NavLink>
          );
        })}
      </nav>

      {/* Right side */}
      <div className="ml-auto flex items-center gap-3">
        <NetworkSyncIndicator />
        <PendingBadge />
        <GlobalSearch />

        {/* Admin role indicator */}
        {isAdmin && (
          <Badge variant="locked" size="sm">
            {translateCopy("ui.admin_4e7afeb")}
          </Badge>
        )}

        {/* Notification bell */}
        <div className="relative" ref={notificationsRef}>
          <button
            type="button"
            aria-label={translateCopy("ui.top_nav_open_notifications")}
            aria-expanded={notificationsOpen}
            aria-controls={NOTIFICATIONS_PANEL_ID}
            disabled={!notificationsEnabled}
            onClick={handleToggleNotifications}
            className={`${TOUCH_TARGET} relative rounded-full flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-elevated transition-all disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-text-secondary disabled:hover:bg-transparent`}
          >
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M8 1a5 5 0 015 5v3l1.5 2.5H1.5L3 9V6a5 5 0 015-5z" />
              <path d="M6.5 13.5a1.5 1.5 0 003 0" />
            </svg>
            {unreadCount > 0 && (
              <span
                className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center"
                aria-label={`${unreadCount} unread notifications`}
              >
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div
              id={NOTIFICATIONS_PANEL_ID}
              role="dialog"
              aria-label={translateCopy("ui.top_nav_open_notifications")}
              className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-lg border border-border-default bg-card shadow-lg z-50"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-border-default">
                <span className="text-sm font-semibold text-text-primary">
                  Notifications
                </span>
                <button
                  type="button"
                  onClick={() => void markAllRead()}
                  disabled={unreadCount === 0}
                  className="text-xs text-gold hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  Mark all read
                </button>
              </div>

              {isLoading && notifications.length === 0 ? (
                <div className="px-3 py-6 text-center text-sm text-text-secondary">
                  Loading notifications…
                </div>
              ) : notifications.length === 0 ? (
                <div className="px-3 py-6 text-center text-sm text-text-secondary">
                  No notifications yet.
                </div>
              ) : (
                <ul className="divide-y divide-border-default">
                  {notifications.map((notification) => {
                    const isUnread = !notification.read;
                    return (
                      <li key={notification.id}>
                        <button
                          type="button"
                          onClick={() => {
                            if (isUnread) void markRead(notification.id);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-elevated transition-colors flex items-start gap-2"
                        >
                          <span
                            className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${
                              isUnread ? "bg-gold" : "bg-transparent"
                            }`}
                            aria-hidden="true"
                          />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm text-text-primary truncate">
                              {notification.title}
                            </span>
                            {notification.message && (
                              <span className="block text-xs text-text-secondary line-clamp-2">
                                {notification.message}
                              </span>
                            )}
                            <span className="block text-[11px] text-text-secondary mt-0.5">
                              {formatRelativeTime(notification.createdAt)}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Avatar */}
        <button
          type="button"
          aria-label={translateCopy("ui.top_nav_open_account_settings")}
          onClick={() => router.push("/settings")}
          className={`${TOUCH_TARGET} rounded-full bg-elevated border border-border-default flex items-center justify-center text-text-secondary hover:text-text-primary transition-all`}
        >
          <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="8" cy="5" r="3" />
            <path d="M2 14c0-3.3 2.7-6 6-6s6 2.7 6 6" />
          </svg>
        </button>
      </div>
    </header>
  );
}
