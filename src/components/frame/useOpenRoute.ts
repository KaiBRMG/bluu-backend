'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from '@heroui/react';
import { auth } from '@/firebase-config';
import { meetsMinVersion } from '@/lib/appVersion';
import { readAppVersion } from '@/hooks/useAppVersion';
import { openPage } from '@/lib/openPage';
import type { RouteEntry } from '@/lib/routes';
import { recordRecentPage } from './recentPages';

/**
 * The one way to "go to" a route-list entry, shared by the sidebar and *Go to*.
 * Carries the three rules that used to live in the old sidebar:
 *  - a satellite (`entry.opensWindow`, GoLogin) opens its own window, refused
 *    outright below its minimum shell version — it needs main-process code no
 *    earlier build has. `main.js` re-checks the page permission server-side
 *    (against `accessPath` for that prefix) before it creates the window, and
 *    `match` doubles as the in-window fallback: if the IPC is absent, or an older
 *    shell rejects the path because its `SATELLITE_PREFIXES` predates the entry,
 *    the surface still works inside the main window while the fleet updates;
 *  - a navigable page with a minimum shell version (Snipping Tool) refuses with
 *    a toast on the click. This is not the enforcement — the page re-checks the
 *    floor and renders its own "update required" state — it only stops people
 *    walking into that state from the one place the app invites them to;
 *  - everything else goes through `openPage`: a tab where the shell allows
 *    several, otherwise a push with NavigationWatchdog armed.
 * The version is read on the click, never on render: `readAppVersion` memoises
 * at module scope, so the await is free after the first one.
 */
export function useOpenRoute() {
  const router = useRouter();

  return useCallback(
    async (entry: RouteEntry) => {
      const title = entry.shortName;
      const push = (to: string) => openPage(router, to);

      const satelliteKey = entry.opensWindow;
      if (satelliteKey) {
        if (entry.minShellVersion) {
          const version = await readAppVersion().catch(() => null);
          if (!meetsMinVersion(version, entry.minShellVersion)) {
            toast.danger('Access denied');
            return;
          }
        }
        const openSatellite = window.electronAPI?.window?.openSatellite;
        if (!openSatellite) {
          push(entry.match);
          return;
        }
        try {
          const idToken = await auth.currentUser?.getIdToken();
          if (!idToken) {
            toast.danger('Session expired — sign in again.');
            return;
          }
          const result = await openSatellite(idToken, { path: entry.match, key: satelliteKey, title });
          // An older shell does not know this prefix. With a version floor the
          // in-window copy would be just as unusable, so refuse the same way.
          if (result?.error === 'invalid-path') {
            if (entry.minShellVersion) toast.danger('Access denied');
            else push(entry.match);
            return;
          }
          // Its page loads outside the frame, which records every other page.
          if (result?.success) recordRecentPage(auth.currentUser?.uid, entry.id);
          // 'already-opening' is a double-click while the access check is in
          // flight — the window is on its way.
          if (!result?.success && result?.error !== 'already-opening') {
            toast.danger(result?.error === 'forbidden' ? `You do not have access to ${title}.` : `Could not open ${title}.`);
          }
        } catch {
          toast.danger(`Could not open ${title}.`);
        }
        return;
      }

      if (!entry.href) return;
      if (entry.minShellVersion) {
        const version = await readAppVersion().catch(() => null);
        if (!meetsMinVersion(version, entry.minShellVersion)) {
          toast.danger(`${title} needs app version ${entry.minShellVersion} or newer.`, {
            description: 'Update the desktop app to use it.',
          });
          return;
        }
      }
      push(entry.href);
    },
    [router],
  );
}
