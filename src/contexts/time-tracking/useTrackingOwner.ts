'use client';

import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { ServicesAPI, ServiceStatus } from '@/types/electron';
import type { ShellConfig } from '@/lib/shellServicesConfig';
import { apiRequest } from '@/lib/clientApi';
import { sameAnchor } from './clock';
import { TRACKING_SERVICE, resumeSessionIdOf, type PublishedTracking } from './protocol';

const CONFIG_TIMEOUT_MS = 5_000;
const REASK_DELAY_MS = 1_000;

export type TrackingOwner =
  | { where: 'undecided' }
  | { where: 'page'; resumeSessionId: string | null }
  | { where: 'host'; status: ServiceStatus | null; state: PublishedTracking | null };

const UNDECIDED: TrackingOwner = { where: 'undecided' };
const IN_PAGE: TrackingOwner = { where: 'page', resumeSessionId: null };

/** The rollout switch; `fallback` when it cannot be read in time. */
async function hostPreferred(fallback: boolean): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(CONFIG_TIMEOUT_MS);
    const res = await apiRequest('/api/shell/config', { cache: 'no-store', signal });
    if (!res.ok) return fallback;
    return ((await res.json()) as ShellConfig).services.tracking === true;
  } catch {
    return fallback;
  }
}

/**
 * Where this page's time tracking runs, asked of the shell before the page may
 * start an engine. A shell without services (or a browser) answers at once:
 * here, exactly as before. The shell has the last word, so a page reloaded
 * mid-shift gets the running copy back whatever the switch now says.
 */
export function useTrackingOwner(services: ServicesAPI | undefined, user: User | null): TrackingOwner {
  const [owner, setOwner] = useState<{ uid: string; value: TrackingOwner } | null>(null);
  const uid = user?.uid ?? null;

  useEffect(() => {
    if (!services || !user) return;
    const mine = user.uid;
    let cancelled = false;
    let reask: ReturnType<typeof setTimeout> | undefined;
    const update = (next: (prev: TrackingOwner) => TrackingOwner) => {
      if (cancelled) return;
      setOwner(prev => {
        const before = prev?.uid === mine ? prev.value : UNDECIDED;
        const value = next(before);
        return prev?.uid === mine && value === before ? prev : { uid: mine, value };
      });
    };
    const accept = (raw: unknown): PublishedTracking | null => {
      const state = raw as PublishedTracking | null;
      return state?.uid === mine ? state : null;
    };

    const ask = async () => {
      try {
        const [status, raw] = await Promise.all([services.status(), services.getState(TRACKING_SERVICE)]);
        const current = status.services[TRACKING_SERVICE];
        const held = accept(raw);
        // Mid-shift the answer is already known, so do not wait on the network.
        const hosted = current?.owner === 'host';
        const midShift = hosted ? !!held && held.displayState !== 'clocked-out' : !!current?.hold;
        const preferHost = midShift ? hosted : await hostPreferred(hosted);
        if (cancelled) return;
        const answer = await services.acquire(TRACKING_SERVICE, { preferHost });
        if (answer.owner !== 'host') {
          update(() => ({ where: 'page', resumeSessionId: resumeSessionIdOf(answer.resume) }));
          return;
        }
        const [now, state] = await Promise.all([services.status(), services.getState(TRACKING_SERVICE)]);
        update(prev => ({
          where: 'host',
          status: now.services[TRACKING_SERVICE] ?? null,
          state: accept(state) ?? (prev.where === 'host' ? prev.state : null),
        }));
      } catch (err) {
        // Its bridge failed, not the network. Asking again is safe; starting an
        // engine without an answer is not.
        console.error('[TimeTracking] Could not ask the shell where to run:', err);
        if (!cancelled) reask = setTimeout(ask, REASK_DELAY_MS);
      }
    };

    const offs = [
      services.onState(({ service, state }) => {
        if (service !== TRACKING_SERVICE) return;
        const next = accept(state);
        if (!next) return;
        update(prev => {
          if (prev.where !== 'host') return prev;
          // Every message is a fresh copy. Keep the anchor's identity unless it
          // changed: the app frame re-renders on it (useTimerStatus).
          const anchor = prev.state?.anchor ?? null;
          return { ...prev, state: sameAnchor(anchor, next.anchor) ? { ...next, anchor } : next };
        });
      }),
      services.onStatus(all => {
        const status = all.services[TRACKING_SERVICE];
        update(prev => {
          if (prev.where !== 'host') return prev;
          if (status?.owner === 'host') return { ...prev, status };
          // The host gave it up (it lost its sign-in) while this page is still
          // signed in. Ask again rather than show a clock nobody is running.
          clearTimeout(reask);
          reask = setTimeout(ask, REASK_DELAY_MS);
          return UNDECIDED;
        });
      }),
    ];
    void ask();
    return () => {
      cancelled = true;
      clearTimeout(reask);
      offs.forEach(off => off());
    };
  }, [services, user]);

  if (!services || !uid) return IN_PAGE;
  return owner?.uid === uid ? owner.value : UNDECIDED;
}
