'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { onSnapshot, type Query } from 'firebase/firestore';

export interface LiveQuery<T> {
  /** `null` until loaded. */
  rows: T[] | null;
  failed: boolean;
  retry: () => void;
}

/**
 * One live Firestore query that says when it is loading and when it failed.
 * Pass a memoised query (`null` listens to nothing) and a `read` declared
 * outside the component: a new one of either starts a new listener.
 */
export function useLiveQuery<T>(q: Query | null, read: (id: string, data: Record<string, unknown>) => T): LiveQuery<T> {
  const [attempt, setAttempt] = useState(0);
  // Kept with the query it answers, so one creator's rows never show under another.
  const [result, setResult] = useState<{ of: Query; attempt: number; rows: T[] | null } | null>(null);

  useEffect(() => {
    if (!q) return;
    return onSnapshot(
      q,
      snap => setResult({ of: q, attempt, rows: snap.docs.map(d => read(d.id, d.data())) }),
      () => setResult({ of: q, attempt, rows: null }),
    );
  }, [q, attempt, read]);

  const current = result && result.of === q && result.attempt === attempt ? result : null;
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  const rows = current?.rows ?? null;
  const failed = current !== null && current.rows === null;
  return useMemo(() => ({ rows, failed, retry }), [rows, failed, retry]);
}
