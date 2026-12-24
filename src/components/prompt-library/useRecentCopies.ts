'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { usePromptLibrary } from '@/contexts/PromptLibraryContext';

const MAX_RECENT = 5;
const CHANGED = 'bluu:prompt-copied';

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  // Another tab of the app on this computer.
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

function parse(raw: string): string[] {
  try {
    const ids: unknown = JSON.parse(raw);
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * The prompts this person last copied on this computer, latest first.
 *
 * Ids only, never the text: a prompt they lose access to must not live on here,
 * and what gets copied again is always the current version.
 */
export function useRecentCopies(uid: string) {
  const { lib } = usePromptLibrary();
  const key = `${lib.recentKey}:${uid}`;
  const raw = useSyncExternalStore(subscribe, () => read(key), () => '[]');
  const recentIds = useMemo(() => parse(raw), [raw]);

  const remember = useCallback(
    (id: string) => {
      try {
        const next = [id, ...parse(read(key)).filter(other => other !== id)].slice(0, MAX_RECENT);
        localStorage.setItem(key, JSON.stringify(next));
        window.dispatchEvent(new Event(CHANGED));
      } catch {
        // Storage full or unavailable: the copy itself worked, only the shortcut is lost.
      }
    },
    [key],
  );

  return { recentIds, remember };
}
