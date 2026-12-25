'use client';

import { useEffect, useRef } from 'react';
import { auth } from '@/firebase-config';
import { useAuth } from '@/components/AuthProvider';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';
import { getAppInfo } from '@/lib/appVersion';
import { clearPermissionsCache } from '@/lib/permissionsCache';
import { compareSemver } from '@/lib/semver';

/** The shell version this machine last ran. */
const VERSION_KEY = 'bluu:shell-version';
/** No record and at least this version: the machine has just updated to it. */
const FIRST_TRACKED = '2.0.0';

/**
 * Signs the employee out on the first start after the desktop app has changed
 * version. Kept per machine, not on the user doc: one person can run two
 * machines on different versions.
 *
 * Web code, so it works in shells already installed. A shift still open is
 * clocked out first, as Sign out does. The version is recorded only once the
 * sign-out has happened, so a failure is retried at the next start.
 */
export default function ShellUpdateSignOut() {
  const { user } = useAuth();
  const { isHydrating, clockOutAndFlush } = useTimerStatus();
  const doneRef = useRef(false);

  useEffect(() => {
    if (doneRef.current || !window.electronAPI?.isElectron) return;
    let cancelled = false;

    (async () => {
      const { appVersion } = await getAppInfo();
      await auth.authStateReady();
      if (!appVersion || cancelled || doneRef.current) return;

      let last: string | null;
      try { last = localStorage.getItem(VERSION_KEY); } catch { return; }
      const updated = last ? last !== appVersion : compareSemver(appVersion, FIRST_TRACKED) >= 0;

      if (updated && auth.currentUser) {
        // Until then the app does not know of an open shift. Re-runs when it does.
        // `user` as well: Firebase has a user before AuthProvider has finished
        // checking them, and time tracking with no user says "clocked out", not
        // "hydrating". Signing out there would leave the shift open and fail
        // AuthProvider's read with "Missing or insufficient permissions".
        if (!user || isHydrating) return;
        doneRef.current = true;
        try {
          await clockOutAndFlush();
        } catch (error) {
          console.error('[ShellUpdateSignOut] clock-out failed:', error);
        }
        try {
          clearPermissionsCache();
          localStorage.removeItem('sessionToken');
          await auth.signOut();
        } catch (error) {
          console.error('[ShellUpdateSignOut] sign-out failed:', error);
          return;
        }
      }
      doneRef.current = true;
      try { localStorage.setItem(VERSION_KEY, appVersion); } catch { /* retried next start */ }
    })();

    return () => { cancelled = true; };
  }, [user, isHydrating, clockOutAndFlush]);

  return null;
}
