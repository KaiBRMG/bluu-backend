'use client';

import { useCallback, useState } from 'react';
import { toast } from '@heroui/react';
import type { GrowthCategory } from '@/lib/growth/category';
import type { GrowthAccount } from '@/types/firestore';

/** Re-file an account. A label change only: its id is platform and handle, so no history moves. */
export function useSetCategory(onSetCategory: (id: string, category: GrowthCategory | null) => Promise<void>) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const setCategory = useCallback(async (account: GrowthAccount, category: GrowthCategory | null) => {
    setBusyId(account.id);
    try {
      await onSetCategory(account.id, category);
      toast.success(category
        ? `@${account.handle} is now filed under ${category}`
        : `@${account.handle} is now unfiled`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : 'Could not update that account.');
    } finally {
      setBusyId(null);
    }
  }, [onSetCategory]);

  return { busyId, setCategory };
}
