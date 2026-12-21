"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useFreighterIdentity } from "@/hooks/useFreighterIdentity";
import { SideNavBar } from "@/components/layout/SideNavBar";
import { useUIStore } from "@/store/useUIStore";
import { clsx } from "clsx";

const ROUTES_WITH_OWN_SIDEBAR = ["/assets"];

interface AppSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function AppSidebar({ isOpen, onClose }: AppSidebarProps) {
  const pathname = usePathname();
  const { address, isAuthorized, connectWallet } = useFreighterIdentity();
  const [isDesktop, setIsDesktop] = useState(true);
  const sidebarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const update = () => setIsDesktop(mediaQuery.matches);
    update();
    mediaQuery.addEventListener("change", update);
    return () => mediaQuery.removeEventListener("change", update);
  }, []);

  const isMobileDrawerOpen = !isDesktop && Boolean(isOpen);
  const isMobileDrawerClosed = !isDesktop && !isOpen;

  useEffect(() => {
    if (!isMobileDrawerOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose?.();
        const toggle = document.querySelector<HTMLElement>(
          '[data-mobile-menu-toggle], [aria-controls="app-sidebar"]',
        );
        toggle?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isMobileDrawerOpen, onClose]);

  const hasOwnSidebar = ROUTES_WITH_OWN_SIDEBAR.some(
    (route) => pathname === route || pathname?.startsWith(`${route}/`),
  );

  if (hasOwnSidebar) return null;

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-bg-overlay z-40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      
      {/* Sidebar - visible on desktop, drawer on mobile */}
      <div
        ref={sidebarRef}
        id="app-sidebar"
        className={clsx(
          "fixed lg:static inset-y-0 left-0 z-50 transform transition-transform duration-300 lg:transform-none",
          isOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
        {...(isMobileDrawerClosed
          ? { inert: "" as unknown as boolean, "aria-hidden": true }
          : {})}
        {...(isMobileDrawerOpen
          ? {
              role: "dialog",
              "aria-modal": true,
              "aria-label": "Sidebar menu",
            }
          : {})}
      >
        <SideNavBar
          activePath={pathname ?? ""}
          isConnected={isAuthorized}
          onConnectWallet={() => {
            void connectWallet();
            onClose?.();
          }}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebar}
          walletAddress={address}
          onClose={onClose}
        />
      </div>
    </>
  );
}