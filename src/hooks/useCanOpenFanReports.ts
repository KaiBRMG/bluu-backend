'use client';

import { useUserData } from '@/hooks/useUserData';

/** Whether a fan's name may link to their report. Read off the user already in context, so a table can ask without a request. */
export function useCanOpenFanReports(): boolean {
  return useUserData().userData?.permittedPageIds?.includes('ca-fan-analytics') ?? false;
}
