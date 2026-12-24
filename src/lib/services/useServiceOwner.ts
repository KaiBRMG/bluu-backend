'use client';

import { useEffect, useState } from 'react';
import { closeKeyedToast, showKeyedToast } from '@/lib/keyedToast';
import type { ShellServiceName } from '@/lib/shellServicesConfig';
import { hostPreferred } from './shellConfig';

const REASK_DELAY_MS = 1_000;

/**
 * Where a service runs for this page:
 *  - `undecided`: the shell has not answered. Start nothing.
 *  - `page`: run it here. Always the answer in a browser and on an old shell.
 *  - `host`: the shell's hidden host runs it. Read what it publishes.
 *  - `stopped`: the host gave up and this page may not take over (other tabs
 *    are open, and each would run its own copy).
 */
export type ServiceOwner = 'undecided' | 'page' | 'host' | 'stopped';

/**
 * Asks the shell where a service runs, before the page may start its own copy.
 * For every service except time tracking, whose answer also carries an open
 * shift (`useTrackingOwner`). See documentation/electron.md "The service host".
 */
export function useServiceOwner(
  name: ShellServiceName,
  uid: string | null,
  label: string,
  { satellite = false }: { satellite?: boolean } = {},
): ServiceOwner {
  const services = typeof window === 'undefined' ? undefined : window.electronAPI?.services;
  const [answer, setAnswer] = useState<{ uid: string; owner: ServiceOwner } | null>(null);

  useEffect(() => {
    if (!services || !uid) return;
    let cancelled = false;
    let reask: ReturnType<typeof setTimeout> | undefined;
    let owner: ServiceOwner = 'undecided';
    const settle = (next: ServiceOwner) => {
      if (cancelled || next === owner) return;
      owner = next;
      setAnswer({ uid, owner: next });
    };

    const ask = async () => {
      try {
        const current = (await services.status()).services[name];
        const hosted = current?.owner === 'host';
        // The shell ignores a satellite's preference, so it does not look one up.
        const preferHost = !satellite && await hostPreferred(name, uid, hosted);
        if (cancelled) return;
        const reply = await services.acquire(name, { preferHost });
        // A satellite window has no say. It works only if no host does.
        if (reply.owner === 'none') return settle(hosted ? 'host' : 'page');
        if (reply.owner === 'page') return settle('page');
        if ((await services.status()).services[name]?.phase !== 'stopped') return settle('host');
        // The host used up its restarts. Take the work back if the shell allows it.
        const fallback = await services.acquire(name, { preferHost: false });
        settle(fallback.owner === 'page' ? 'page' : 'stopped');
      } catch (err) {
        console.error(`[services] Could not ask the shell where ${name} runs:`, err);
        askSoon();
      }
    };
    const askSoon = () => {
      clearTimeout(reask);
      if (!cancelled) reask = setTimeout(ask, REASK_DELAY_MS);
    };

    const off = services.onStatus(all => {
      const status = all.services[name];
      if (owner === 'undecided') return; // the question in flight will see this
      if (status?.owner === 'host' && status.phase !== 'stopped') settle('host'); // moved there by another tab, or retried
      else if (owner === 'host') askSoon(); // stopped, or given up with the sign-in
    });
    void ask();
    return () => {
      cancelled = true;
      clearTimeout(reask);
      off();
    };
  }, [services, name, uid, satellite]);

  const owner: ServiceOwner = !services ? 'page' : answer && answer.uid === uid ? answer.owner : 'undecided';

  useEffect(() => {
    if (owner !== 'stopped') return;
    const id = `service-${name}`;
    showKeyedToast(id, `${label} stopped working`, {
      variant: 'danger',
      timeout: 0,
      actionProps: { children: 'Retry', onPress: () => { closeKeyedToast(id); void services?.retry(name); } },
    });
    return () => closeKeyedToast(id);
  }, [owner, name, label, services]);

  return owner;
}
