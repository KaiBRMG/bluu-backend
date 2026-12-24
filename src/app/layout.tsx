import type { Metadata } from "next";
import { Google_Sans } from "next/font/google";
import "./globals.css";
import { Suspense } from "react";
import { AppToasts } from "@/components/AppToasts";
import { HeroProviders } from "@/components/HeroProviders";

// Google Sans (variable), self-hosted by next/font (no third-party request at
// start-up). Chosen over the spec's Inter by the user on 2026-12-22. The theme
// maps `--font-sans` to `--font-google-sans` (globals.css); `opsz` backs
// `font-optical-sizing: auto` and `GRAD` is pinned to 0 on <body>.
const googleSans = Google_Sans({
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz", "GRAD"],
  variable: "--font-google-sans",
  // next/font has no metric overrides for Google Sans, so it cannot build a
  // size-adjusted fallback (it warns and skips). Say so, and name the system
  // stack it falls back to instead.
  adjustFontFallback: false,
  fallback: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Bluu Backend",
  description: "Internal company application",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // `dark` is static: the HeroUI theme's light values sit on :root, so any
    // moment without the class would paint light (final-redesign.md C6).
    // The start-up scripts (lib/v2Gate.ts, lib/pageLoad.ts) mark <html> before React.
    <html lang="en" className={`dark ${googleSans.variable}`} suppressHydrationWarning>
      <head>
        {/* Creator avatars normally render from an inlined `data:` thumbnail and
            touch no network at all. This covers the fallback path — a creator
            whose thumbnail has not been backfilled yet — where the first avatar
            would otherwise pay DNS + TLS to a host nothing else in the app
            talks to. `crossOrigin` because the images are fetched anonymously;
            omitting it opens a connection the image load cannot reuse. */}
        <link
          rel="preconnect"
          href="https://firebasestorage.googleapis.com"
          crossOrigin="anonymous"
        />
      </head>
      <body
        className="font-sans antialiased bg-background text-foreground"
      >
        <HeroProviders>
          {children}
          {/* Reads the address, so it needs a boundary under Cache Components. */}
          <Suspense fallback={null}><AppToasts /></Suspense>
        </HeroProviders>
      </body>
    </html>
  );
}
