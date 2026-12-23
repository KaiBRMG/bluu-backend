'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { getCache, setCache } from '@/lib/queryCache';

/** The routes are browser-cached for 60s too; this keeps a tab flip free. */
const TTL_MS = 60_000;

/**
 * One analytics route (Chatter, Fan or OnlyFans Analytics), read through
 * `queryCache` (60s), the way the salary surfaces read theirs. `reload(true)`
 * forces past both caches. A forced reload keeps the current figures on screen
 * (stale is not empty); a new URL clears them unless `keepPrevious`, for a page
 * that can tell from the answer itself which question it belongs to. Only the
 * latest request may write. A failed read is a state, never an empty page.
 */
export function useAnalytics<T>(url: string | null, { keepPrevious = false }: { keepPrevious?: boolean } = {}) {
  const { user } = useAuth();
  const authFetch = useAuthFetch();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(0);

  const reload = useCallback(
    async (force = false) => {
      const request = ++latest.current;
      if (!user || !url) return;
      const key = `bluu_bx_analytics_v1:${user.uid}:${url}`;
      if (!force) {
        const cached = getCache<T>(key, TTL_MS);
        if (cached) {
          setData(cached);
          setLoading(false);
          setError(null);
          return;
        }
        if (!keepPrevious) setData(null);
        setLoading(true);
      }
      setError(null);
      try {
        const body = (await authFetch(url, { cache: force ? 'no-store' : 'default' })) as T;
        setCache(key, body);
        if (request === latest.current) setData(body);
      } catch (err) {
        if (request === latest.current) setError(err instanceof Error ? err.message : 'Could not load');
      } finally {
        if (request === latest.current) setLoading(false);
      }
    },
    [user, url, authFetch, keepPrevious],
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}
