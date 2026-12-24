'use client';

import { usePathname } from 'next/navigation';
import { Toast, ToastQueue } from '@heroui/react';

/** A new notification: its own corner, so it never replaces the answer to something the person just did. */
export const arrivalQueue = new ToastQueue();

/**
 * The app's only toast region. In the root layout, because `toast()` draws
 * nothing on a page without one, and every window and public page calls it.
 */
export function AppToasts() {
  const pathname = usePathname();
  // Onboarding: at the top, so a message never covers the step's buttons.
  // Creator portal: clear of the fixed bottom bar, which holds the navigation.
  const placement = pathname?.startsWith('/onboarding') ? 'top' : 'bottom';
  const aboveNav = pathname?.startsWith('/creator/') || pathname === '/creator';
  return (
    <>
      <Toast.Provider
        placement={placement}
        className={aboveNav ? 'max-md:bottom-[calc(5rem+env(safe-area-inset-bottom))]' : undefined}
      />
      <Toast.Provider queue={arrivalQueue} placement="top start" aria-label="New notifications" />
    </>
  );
}
