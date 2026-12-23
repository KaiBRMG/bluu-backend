'use client';

import { useMemo } from 'react';
import { collection, query, where, type QueryConstraint } from 'firebase/firestore';
import { db } from '@/firebase-config';
import { useAuthFetch } from '@/hooks/useAuthFetch';
import { useLiveQuery, type LiveQuery } from '@/hooks/useLiveQuery';
import { CAMPAIGN_TYPES, firestoreToEntry, type CRStatus, type CampaignEntry } from '@/lib/campaignTracking';

export type LiveEntries = LiveQuery<CampaignEntry>;

export const isCampaign = (type: CampaignEntry['type']) => (CAMPAIGN_TYPES as readonly string[]).includes(type);

const entries = (...constraints: QueryConstraint[]) => query(collection(db, 'campaign-tracking'), ...constraints);

/** One agent's own campaigns that are not archived. */
export function useMyCampaigns(uid: string | null): LiveEntries {
  const q = useMemo(() => uid
    ? entries(where('createdBy', '==', uid), where('type', 'in', [...CAMPAIGN_TYPES]), where('isArchived', '==', false))
    : null, [uid]);
  return useLiveQuery(q, firestoreToEntry);
}

/** One creator's campaigns, archived ones included. One creator at a time on purpose. */
export function useCreatorCampaigns(creatorId: string | null): LiveEntries {
  const q = useMemo(() => creatorId
    ? entries(where('creatorID', '==', creatorId), where('type', 'in', [...CAMPAIGN_TYPES]))
    : null, [creatorId]);
  return useLiveQuery(q, firestoreToEntry);
}

/** The two status-keyed queries cannot also ask for types, so campaigns are dropped here. */
function useCustoms(live: LiveEntries): LiveEntries {
  return useMemo(() => ({ ...live, rows: live.rows?.filter(e => !isCampaign(e.type)) ?? null }), [live]);
}

const MINE: CRStatus[] = ['Awaiting Approval', 'In Progress', 'Rejected', 'Completed'];

/** One agent's own custom requests that are not archived. */
export function useMyCustoms(uid: string | null): LiveEntries {
  const q = useMemo(() => uid ? entries(where('createdBy', '==', uid), where('status', 'in', MINE)) : null, [uid]);
  return useCustoms(useLiveQuery(q, firestoreToEntry));
}

/** One creator's custom requests. Archived ones always load, so search can reach them; completed ones only when asked for. */
export function useCreatorCustoms(creatorId: string | null, withCompleted: boolean): LiveEntries {
  const q = useMemo(() => {
    if (!creatorId) return null;
    const statuses: CRStatus[] = ['Awaiting Approval', 'In Progress', 'Rejected', 'Archived', ...(withCompleted ? ['Completed' as const] : [])];
    return entries(where('creatorID', '==', creatorId), where('status', 'in', statuses));
  }, [creatorId, withCompleted]);
  return useCustoms(useLiveQuery(q, firestoreToEntry));
}

/** The writes. The listeners above show the result, so nothing is returned. */
export function useEntryWrites() {
  const authFetch = useAuthFetch();
  return useMemo(() => {
    const send = async (path: string, method: string, body: object) => {
      await authFetch(`/api/campaign-tracking/${path}`, { method, body: JSON.stringify(body) });
    };
    return {
      create: (input: object) => send('create', 'POST', input),
      update: (id: string, changes: object) => send(id, 'PATCH', changes),
      transfer: (id: string, toUid: string) => send(`${id}/transfer`, 'POST', { toUid }),
      // The two archive mechanisms (campaign-tracking.md): a campaign is flagged
      // and counts as paid in full; a custom request changes status, its total
      // drops to what was paid, and `isArchived` must be cleared explicitly.
      archive: (entry: CampaignEntry) => send(entry.id, 'PATCH', isCampaign(entry.type)
        ? { isArchived: true, amountPaid: entry.totalAmount }
        : { status: 'Archived', totalAmount: entry.amountPaid, isArchived: false }),
      unarchive: (entry: CampaignEntry) => send(entry.id, 'PATCH', isCampaign(entry.type)
        ? { isArchived: false }
        : { status: 'In Progress', isArchived: false }),
    };
  }, [authFetch]);
}

export type EntryWrites = ReturnType<typeof useEntryWrites>;
