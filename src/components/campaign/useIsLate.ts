'use client';

import { useCallback, useMemo } from 'react';
import { useNow } from '@/hooks/useNow';
import type { CampaignEntry, Creator } from '@/lib/campaignTracking';
import { isOverdue } from '@/lib/timezone';

/** Late in the zone the date was quoted in, else the creator's own; never the viewer's. */
export function useIsLate(creators: Creator[]) {
  const now = useNow();
  const zones = useMemo(() => new Map(creators.map(c => [c.creatorID, c.defaultTimezone])), [creators]);
  return useCallback(
    (e: CampaignEntry) => e.status !== 'Completed' && e.status !== 'Archived'
      && isOverdue(e.dueDate, e.dueDateTimezone || zones.get(e.creatorID), now),
    [zones, now],
  );
}
