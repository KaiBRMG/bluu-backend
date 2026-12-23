'use client';

import { useMemo } from 'react';
import { auth } from '@/firebase-config';
import { clearPermissionsCache } from '@/lib/permissionsCache';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';

/** The feedback form the old Home "Welcome" card linked to (REDESIGN.md §4.4). */
const FEEDBACK_URL = 'https://forms.gle/wdxoEFSH7GxXo8Wg8';

/**
 * What the account menu does, wherever it is drawn. Sign-out clocks out and
 * flushes first (the same soft clock-out as app close), so the session never
 * stays open server-side.
 *
 * Reads `useTimerStatus`, not the full tracking context, so a caller does not
 * re-render every second.
 */
export function useAccountActions() {
  const { clockOutAndFlush } = useTimerStatus();

  return useMemo(() => ({
    // Opens in the system browser (the shell's window-open handler).
    giveFeedback: () => { window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer'); },
    signOut: async () => {
      try {
        await clockOutAndFlush();
      } catch (error) {
        console.error('Clock-out on sign out failed:', error);
      }
      try {
        clearPermissionsCache();
        localStorage.removeItem('sessionToken');
        await auth.signOut();
      } catch (error) {
        console.error('Sign out error:', error);
      }
    },
  }), [clockOutAndFlush]);
}
