'use client';

import { useSyncExternalStore } from 'react';
import { isBlackedOut, subscribeBlackout } from '@/lib/v2Gate';

/**
 * TEMPORARY (lib/v2Gate.ts). While the window is black the app is not mounted at
 * all, rather than hidden: another blocking dialog opening underneath would
 * take the clicks meant for the update button.
 */
export default function V2ShellGate({ children }: { children: React.ReactNode }) {
  const black = useSyncExternalStore(subscribeBlackout, isBlackedOut, () => false);
  return black ? null : <>{children}</>;
}
