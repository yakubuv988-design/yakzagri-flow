// src/app/layout.tsx
import type { Metadata } from "next";
import { Manrope } from "next/font/google";

import "./globals.css";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/layout/AppShell";
import { AuthProvider } from "@/hooks/useAuth";
import { AnalyticsProvider } from "@/components/AnalyticsProvider";
import { ToastContainer } from "@/components/ui/ToastContainer";
import { ToastProvider } from "@/hooks/useToast";
import { ThemeProvider } from "@/hooks/useTheme";
import RegisterSW from "@/components/RegisterSW";
import { FeatureFlagsProvider } from "@/components/FeatureFlagsProvider";
import { FlagDebugPanel } from "@/components/admin/FlagDebugPanel";
import { LocaleProvider } from "@/lib/i18n/LocaleProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
  preload: true,
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  preload: true,
});

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope",
});

/**
 * External CDN resources loaded by the app. Each entry MUST carry a valid
 * Subresource Integrity (SRI) hash so a compromised CDN cannot inject code.
 * Hashes are sha384 and are verified on build by scripts/verify-sri.mjs.
 */
const EXTERNAL_RESOURCES = [
  {
    href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
    integrity:
      "sha384-REPLACE_WITH_INTER_CSS_SHA384",
  },
] as const;

export const metadata: Metadata = {
  title: "Amana — Secure Agricultural Escrow",
  description: "Blockchain-powered agricultural trade settlement",
  manifest: "/manifest.json",
  themeColor: "#1a3a1a",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Amana",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
    "apple-mobile-web-app-status-bar-style": "black-translucent",
    "apple-mobile-web-app-title": "Amana",
  },
};

/**
 * Inline script that runs before paint to apply the persisted theme class
 * on <html>, preventing a flash of the wrong theme (FOUC).
 * Reads from localStorage; falls back to system preference.
 */
const themeScript = `
(function(){
  try {
    var stored = localStorage.getItem('amana-theme-preference');
    var pref = stored || 'system';
    var dark;
    if (pref === 'system') {
      dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    } else {
      dark = pref === 'dark';
    }
    document.documentElement.classList.add(dark ? 'dark' : 'light');
    var storedLocale = localStorage.getItem('amana-locale');
    if (storedLocale) {
      document.documentElement.lang = storedLocale;
    }
  } catch(e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-NG" dir="ltr" suppressHydrationWarning>
      <head>
        {EXTERNAL_RESOURCES.map((resource) => (
          <link
            key={resource.href}
            rel="stylesheet"
            href={resource.href}
            integrity={resource.integrity}
            crossOrigin="anonymous"
          />
        ))}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${manrope.variable} font-sans bg-primary text-text-primary antialiased`}
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[9999] focus:inline-block focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-base focus:font-semibold focus:text-black focus:shadow-lg focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black dark:focus:bg-black dark:focus:text-white dark:focus-visible:outline-white"
        >
          Skip to main content
        </a>
        <LocaleProvider>
          <ThemeProvider>
            <AnalyticsProvider>
              <AuthProvider>
                <ToastProvider>
                  <FeatureFlagsProvider>
                    <AppShell>{children}</AppShell>
                    <RegisterSW />
                    <ToastContainer />
                    <FlagDebugPanel />
                  </FeatureFlagsProvider>
                </ToastProvider>
              </AuthProvider>
            </AnalyticsProvider>
          </ThemeProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
