'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query, where, type Query } from 'firebase/firestore';
import { db } from '@/firebase-config';
import { useAuthFetch } from '@/hooks/useAuthFetch';

export const CONTENT_TYPES = ['SFW', 'NSFW', 'OF TL', 'PPV', 'Dripfeed'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export interface DescriptionRow { qty: string; content: string }

export interface ContentRequest {
  id: string;
  contentType: ContentType;
  contentSummary: string;
  description: DescriptionRow[];
  comment: string;
  /** `YYYY-MM-DD`, optionally with a time: a day in the creator's timezone. */
  dueDate: string | null;
  createdAt: string | null;
  completedAt: string | null;
  status: 'Outstanding' | 'Completed';
  creatorID: string;
}

/** What the form edits. */
export type ContentRequestInput = Pick<ContentRequest, 'contentType' | 'contentSummary' | 'description' | 'comment'> & { dueDate: string };

function toIso(value: unknown): string | null {
  const stamp = value as { toDate?: () => Date } | null | undefined;
  return typeof stamp?.toDate === 'function' ? stamp.toDate().toISOString() : null;
}

function toRequest(id: string, data: Record<string, unknown>): ContentRequest {
  return {
    id,
    contentType: (data.contentType as ContentType) ?? 'SFW',
    contentSummary: (data.contentSummary as string) ?? '',
    description: (data.description as DescriptionRow[]) ?? [],
    comment: (data.comment as string) ?? '',
    dueDate: typeof data.dueDate === 'string' ? data.dueDate : toIso(data.dueDate),
    createdAt: toIso(data.createdAt),
    completedAt: toIso(data.completedAt),
    status: (data.status as ContentRequest['status']) ?? 'Outstanding',
    creatorID: (data.creatorID as string) ?? '',
  };
}

export interface LiveRequests {
  /** `null` until loaded. */
  requests: ContentRequest[] | null;
  failed: boolean;
  retry: () => void;
}

/** One live query. Pass a memoised query; `null` listens to nothing. */
function useLiveRequests(q: Query | null): LiveRequests {
  const [attempt, setAttempt] = useState(0);
  // Kept with the query it answers, so one creator's rows never show under another.
  const [result, setResult] = useState<{ of: Query; attempt: number; requests: ContentRequest[] | null } | null>(null);

  useEffect(() => {
    if (!q) return;
    return onSnapshot(
      q,
      snap => setResult({ of: q, attempt, requests: snap.docs.map(d => toRequest(d.id, d.data())) }),
      () => setResult({ of: q, attempt, requests: null }),
    );
  }, [q, attempt]);

  const current = result && result.of === q && result.attempt === attempt ? result : null;
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  return { requests: current?.requests ?? null, failed: current !== null && current.requests === null, retry };
}

/** Everything outstanding, and everything finished but not yet dismissed, for every creator. */
export function useContentPlanOverview(): { outstanding: LiveRequests; completed: LiveRequests } {
  const [queries] = useState(() => {
    const live = (status: ContentRequest['status'], ...order: Parameters<typeof orderBy>) =>
      query(collection(db, 'content-planning'), where('status', '==', status), where('isArchived', '==', false), orderBy(...order));
    return { outstanding: live('Outstanding', 'dueDate', 'asc'), completed: live('Completed', 'createdAt', 'desc') };
  });
  return { outstanding: useLiveRequests(queries.outstanding), completed: useLiveRequests(queries.completed) };
}

/** One creator's requests. One at a time on purpose: every creator's history at once would multiply reads. */
export function useCreatorContentPlan(creatorId: string | null, withCompleted: boolean): LiveRequests {
  const q = useMemo(() => creatorId ? query(
    collection(db, 'content-planning'),
    where('creatorID', '==', creatorId),
    where('status', 'in', withCompleted ? ['Outstanding', 'Completed'] : ['Outstanding']),
    orderBy('dueDate', 'asc'),
  ) : null, [creatorId, withCompleted]);
  return useLiveRequests(q);
}

/** The writes. The listeners above show the result, so nothing is returned. */
export function useContentPlanWrites() {
  const authFetch = useAuthFetch();
  return useMemo(() => {
    const send = async (path: string, method: string, body?: object) => {
      await authFetch(`/api/content-planning${path}`, { method, ...(body && { body: JSON.stringify(body) }) });
    };
    return {
      create: (input: ContentRequestInput & { creatorID: string }) => send('', 'POST', input),
      update: (id: string, changes: Partial<ContentRequestInput>) => send(`/${id}`, 'PATCH', changes),
      complete: (id: string) => send(`/${id}/manager-complete`, 'POST'),
      dismiss: (id: string) => send(`/${id}/dismiss`, 'POST'),
      dismissAll: () => send('/dismiss-all', 'POST'),
      remove: (id: string) => send(`/${id}`, 'DELETE'),
    };
  }, [authFetch]);
}

export type ContentPlanWrites = ReturnType<typeof useContentPlanWrites>;
