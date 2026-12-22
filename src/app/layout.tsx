import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { HeroProviders } from "@/components/HeroProviders";

// Inter, self-hosted by next/font (no third-party request at start-up). The
// v2.0 theme maps `--font-sans` to `--font-inter` (globals.css, REDESIGN.md §3.4).
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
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
    // next-themes stays until Phase 10 only because ui/sonner.tsx reads it.
    <html lang="en" className={`dark ${inter.variable}`} suppressHydrationWarning>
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
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
          <HeroProviders>{children}</HeroProviders>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
