'use client';

import { useEffect, useState } from 'react';
import type { ShellServiceName } from '@/lib/shellServicesConfig';

/**
 * What the host last published for a service, for this person only: a page can
 * outlive a sign-out by a moment and must not show the last person's state.
 */
export function usePublishedState<T extends { uid: string }>(
  name: ShellServiceName,
  uid: string | null,
  active: boolean,
): T | null {
  const [state, setState] = useState<T | null>(null);
  useEffect(() => {
    const services = window.electronAPI?.services;
    if (!active || !services) return;
    let live = true;
    let heard = false;
    const off = services.onState(message => {
      if (message.service !== name) return;
      heard = true;
      setState(message.state as T | null);
    });
    void services.getState(name).then(current => { if (live && !heard) setState(current as T | null); });
    return () => { live = false; off(); };
  }, [name, active]);
  return active && state?.uid === uid ? state : null;
}
