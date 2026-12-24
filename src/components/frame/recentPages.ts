'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { resolveRoute } from '@/lib/routes';

/**
 * The pages this person opened, latest first, for the sidebar's Quick Access.
 * Kept on this computer, per person: no Firestore and no request. Every tab of the
 * desktop app shares it, and hears of a change through the `storage` event.
 */
const keyOf = (uid: string) => `sidebar_recent_pages:${uid}`;
/** `storage` reaches only the OTHER tabs; this tells the page that wrote it. */
const CHANGED = 'sidebar-recent-pages';

function readRaw(uid: string | undefined): string {
  if (!uid) return '';
  try { return localStorage.getItem(keyOf(uid)) ?? ''; } catch { return ''; }
}

function parse(raw: string): string[] {
  try {
    const ids: unknown = JSON.parse(raw || '[]');
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Every page once, so the list never outgrows the route list. `sidebarGroups` picks what shows. */
export function recordRecentPage(uid: string | undefined, id: string) {
  if (!uid) return;
  const ids = parse(readRaw(uid));
  if (ids[0] === id) return;
  try {
    localStorage.setItem(keyOf(uid), JSON.stringify([id, ...ids.filter(other => other !== id)]));
    window.dispatchEvent(new Event(CHANGED));
  } catch { /* storage full or blocked */ }
}

function subscribe(onChange: () => void) {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** Records the page being shown, and returns the ids, latest first. */
export function useRecentPages(uid: string | undefined, pathname: string): string[] {
  const route = resolveRoute(pathname);
  const id = route?.parentId ?? route?.id; // a record page (one fan) counts as its parent

  useEffect(() => {
    if (!id) return;
    const record = () => recordRecentPage(uid, id);
    record();
    // Switching to a desktop tab that is already open navigates nothing; it only focuses its page.
    window.addEventListener('focus', record);
    return () => window.removeEventListener('focus', record);
  }, [uid, id]);

  const raw = useSyncExternalStore(subscribe, useCallback(() => readRaw(uid), [uid]), () => '');
  return useMemo(() => parse(raw), [raw]);
}
