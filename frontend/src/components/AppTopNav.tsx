"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTranslation } from "@/lib/i18n";

const TOP_NAV = [
  { href: "/dashboard", key: "nav.dashboard" },
  { href: "/trades", key: "nav.trades" },
  { href: "/assets", key: "nav.assets" },
  { href: "/vault", key: "nav.vault" },
] as const;

export default function AppTopNav() {
  const pathname = usePathname();
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link href="/" className="text-lg font-semibold text-slate-900">
          {t("nav.brand")}
        </Link>

        <ul className="hidden items-center gap-6 md:flex">
          {TOP_NAV.map((item) => {
            const active = pathname?.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={
                    active
                      ? "text-sm font-medium text-slate-900"
                      : "text-sm font-medium text-slate-500 hover:text-slate-900"
                  }
                >
                  {t(item.key)}
                </Link>
              </li>
            );
          })}
        </ul>

        <button
          type="button"
          className="inline-flex items-center rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 md:hidden"
          aria-label={menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? t("nav.closeMenu") : t("nav.openMenu")}
        </button>
      </nav>

      {menuOpen && (
        <ul className="space-y-1 border-t border-slate-200 px-4 py-3 md:hidden">
          {TOP_NAV.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                className="block rounded-md px-2 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
                onClick={() => setMenuOpen(false)}
              >
                {t(item.key)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
