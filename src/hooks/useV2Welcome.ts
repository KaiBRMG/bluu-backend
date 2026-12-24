'use client';

import { useCallback } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useAppVersion } from '@/hooks/useAppVersion';
import { useUserData } from '@/hooks/useUserData';
import { parseVersion } from '@/lib/appVersion';
import { apiRequest } from '@/lib/clientApi';
import { useTabShared } from '@/lib/tabShared';

/** Kept in `users/{uid}.dismissedAnnouncements`, so never reuse it for anything else. */
const WELCOME_ID = 'welcome-v2';

/**
 * Whether this person is owed the "Welcome to Bluu Backend v2.0" window: the
 * shell they are running is 2.x, and the server saw them move to it from 0.x or
 * 1.x (`updatedToV2`, set by /api/user/app-version). Someone who joins on 2.x
 * never gets it. Once closed it is gone on every machine.
 */
export function useV2Welcome() {
  const { user } = useAuth();
  const { userData } = useUserData();
  const { version } = useAppVersion();
  // Shared, so closing it in one tab closes it in all of them at once.
  const [closed, setClosed] = useTabShared('v2-welcome-closed', false);

  const due =
    !closed &&
    !!user &&
    version !== null &&
    parseVersion(version)[0] === 2 &&
    userData?.updatedToV2 === true &&
    userData.hasCompletedOnboarding === true &&
    !userData.dismissedAnnouncements?.includes(WELCOME_ID);

  const dismiss = useCallback(() => {
    setClosed(true);
    // If this fails, the window comes back at the next app start.
    apiRequest('/api/user/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dismissedAnnouncements: [WELCOME_ID] }),
    }).then(
      res => { if (!res.ok) console.error('[useV2Welcome] dismiss failed:', res.status); },
      (error: unknown) => console.error('[useV2Welcome] dismiss failed:', error),
    );
  }, [setClosed]);

  return { due, dismiss, version };
}
