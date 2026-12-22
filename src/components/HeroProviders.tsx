'use client';

/**
 * HeroProviders — the two React Aria contexts HeroUI components need from the
 * app (REDESIGN.md §3.7; final-redesign.md step 1).
 *
 * - `I18nProvider` with a FIXED locale, so dates and numbers inside HeroUI
 *   components read the same on every machine. `en-GB` is the locale most of
 *   the app's own display formatters already pass (Q-8 default). Zones never
 *   come from here: use `useViewerTimezone()` / `safeTimezone()` (rule 9g), and
 *   `Africa/Harare` for salary dates (rule 9f).
 * - `RouterProvider`, so a HeroUI part given an `href` navigates through the
 *   Next.js router and arms `NavigationWatchdog`, which otherwise only sees
 *   clicks on plain anchors (CLAUDE.md navigation known issues).
 *
 * Mounted in the root layout so public pages and the Mini App get the locale
 * too; `watchNavigation` is a no-op where no watchdog is mounted.
 *
 * Do NOT copy HeroUI's Next.js locale example (it reads request headers in the
 * root layout, which would make every route dynamic).
 */

import { I18nProvider, RouterProvider } from '@heroui/react';
import { APP_LOCALE } from '@/lib/appLocale';
import { useRouter } from 'next/navigation';
import { watchNavigation } from '@/components/NavigationWatchdog';

export function HeroProviders({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <I18nProvider locale={APP_LOCALE}>
      <RouterProvider
        navigate={(path) => {
          watchNavigation(path, 'link');
          router.push(path);
        }}
      >
        {children}
      </RouterProvider>
    </I18nProvider>
  );
}
