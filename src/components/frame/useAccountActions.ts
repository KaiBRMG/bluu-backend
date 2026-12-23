'use client';

import { useMemo, useState } from 'react';
import { LogOut, MessageSquare, RefreshCw, Settings, type LucideIcon } from 'lucide-react';
import { auth } from '@/firebase-config';
import { clearPermissionsCache } from '@/lib/permissionsCache';
import { useTimerStatus } from '@/contexts/TimeTrackingContext';

/** The feedback form the old Home "Welcome" card linked to (REDESIGN.md §4.4). */
const FEEDBACK_URL = 'https://forms.gle/wdxoEFSH7GxXo8Wg8';

export interface AccountItem { id: string; label: string; icon: LucideIcon; path?: string; danger?: boolean }

/** The account menu, in order: the page's own menu and the desktop shell's native one both list these. */
export const ACCOUNT_MENU: readonly AccountItem[] = [
  { id: 'settings', label: 'Settings', icon: Settings, path: '/applications/settings' },
  // Always available, clocked in or out: it only reads the GitHub releases feed.
  { id: 'update', label: 'Check for Update', icon: RefreshCw },
  { id: 'feedback', label: 'Give feedback', icon: MessageSquare },
  { id: 'signout', label: 'Sign out', icon: LogOut, danger: true },
];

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
  // The dialog runs a network check when it opens, so its owner mounts it only then.
  const [updateOpen, setUpdateOpen] = useState(false);

  const actions = useMemo<Record<string, () => void>>(() => ({
    update: () => setUpdateOpen(true),
    // Opens in the system browser (the shell's window-open handler).
    feedback: () => { window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer'); },
    signout: async () => {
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

  return { actions, updateOpen, setUpdateOpen };
}
